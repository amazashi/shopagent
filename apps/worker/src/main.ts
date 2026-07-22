import { config as loadEnv } from 'dotenv';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { Kafka, logLevel } from 'kafkajs';
import type { PrismaClient as PrismaClientType } from '@shopagent/database';
import { EVENT_TASK_CREATED, KAFKA_TOPIC_AI_TASK } from './kafka.constants';
import type { TaskCreatedEnvelope } from './kafka.constants';
import { TaskProcessor } from './task-processor';
import { WorkerRuntimeSignals } from './runtime-signals';

function loadConfigEnv() {
  const override = process.env.SHOPAGENT_ENV_FILE?.trim();
  const file = override
    ? resolve(process.cwd(), override)
    : resolve(__dirname, '../../api/.env');
  if (!existsSync(file)) {
    throw new Error(
      `Missing runtime configuration: ${file}. Copy apps/api/.env.example to apps/api/.env.`,
    );
  }
  loadEnv({ path: file, override: false });
}

async function connectWithRetry(client: PrismaClientType, attempts = 30, delayMs = 2000) {
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      await client.$connect();
      return;
    } catch (error) {
      if (attempt === attempts) throw error;
      console.warn(`Prisma connect attempt ${attempt}/${attempts} failed, retrying...`);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

async function main() {
  loadConfigEnv();
  const { PrismaClient } = await import('@shopagent/database');

  const brokers = (process.env.KAFKA_BROKERS ?? '127.0.0.1:9094')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

  const prisma = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL });
  await connectWithRetry(prisma);

  const processor = new TaskProcessor(prisma);
  const kafka = new Kafka({
    clientId: 'shopagent-worker-image',
    brokers,
    logLevel: logLevel.ERROR,
  });

  const groupId = process.env.KAFKA_GROUP_ID?.trim() || 'shopagent-worker-image';
  const runtimeSignals = new WorkerRuntimeSignals(groupId);
  await runtimeSignals.start().catch((error) =>
    console.warn(`[worker-runtime] initial signal failed: ${error instanceof Error ? error.message : String(error)}`),
  );
  const sessionTimeout = Number(process.env.KAFKA_SESSION_TIMEOUT_MS ?? 120_000);
  const heartbeatInterval = Number(process.env.KAFKA_HEARTBEAT_INTERVAL_MS ?? 3_000);
  const rebalanceTimeout = Number(process.env.KAFKA_REBALANCE_TIMEOUT_MS ?? 180_000);
  const consumer = kafka.consumer({
    groupId,
    sessionTimeout,
    heartbeatInterval,
    rebalanceTimeout,
  });
  consumer.on(consumer.events.CONNECT, () => void runtimeSignals.connected());
  consumer.on(consumer.events.GROUP_JOIN, () => void runtimeSignals.groupJoined());
  consumer.on(consumer.events.REBALANCING, () => void runtimeSignals.rebalancing());
  consumer.on(consumer.events.CRASH, (event) => void runtimeSignals.crashed(event.payload.error));
  await consumer.connect();
  // The database-level consumed_events claim makes replay idempotent. Starting from
  // the beginning also prevents a restart race from skipping events when the Kafka
  // group has no committed offset yet (for example after a consumer-group rebalance).
  await consumer.subscribe({ topic: KAFKA_TOPIC_AI_TASK, fromBeginning: true });

  const imageMode = process.env.PROVIDER_DEFAULT ?? 'auto';
  const hasImageKey =
    !!process.env.APILIO_API_KEY ||
    !!process.env.OPENAI_HK_API_KEY ||
    !!process.env.IMAGE_API_KEY ||
    !!process.env.OPENAI_API_KEY;

  console.log(
    `Worker listening on ${KAFKA_TOPIC_AI_TASK} (${brokers.join(', ')}) | node=${process.version} provider=${imageMode} imageKey=${hasImageKey} ossIngest=${process.env.STORAGE_PROVIDER === 'oss'} sessionTimeoutMs=${sessionTimeout}`,
  );

  await consumer.run({
    eachMessage: async ({ topic, message }) => {
      if (!message.value) return;
      const envelope = JSON.parse(message.value.toString()) as TaskCreatedEnvelope;
      if (envelope.eventType !== EVENT_TASK_CREATED) return;
      await runtimeSignals.messageStarted();
      try {
        await processor.handleCreated(envelope, topic);
        await runtimeSignals.messageFinished();
      } catch (error) {
        await runtimeSignals.messageFinished(error);
        throw error;
      }
    },
  });
}

main().catch((error) => {
  console.error('Worker failed to start', error);
  process.exitCode = 1;
});
