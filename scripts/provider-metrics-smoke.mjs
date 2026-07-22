#!/usr/bin/env node
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { config as loadEnv } from 'dotenv';
import { PrismaClient } from '@shopagent/database';
import { ProviderRunner } from '../apps/worker/dist/provider/runner.js';
import { providerConcurrency } from '../apps/worker/dist/provider/concurrency.js';

for (const file of [resolve('apps/api/.env')]) {
  if (existsSync(file)) {
    loadEnv({ path: file });
    break;
  }
}

process.env.PROVIDER_DEFAULT = 'auto';
process.env.STORAGE_PROVIDER = 'none';
process.env.IMAGE_POLL_INTERVAL_MS = '50';
process.env.DASHSCOPE_API_KEY = 'provider-metrics-smoke-key';
process.env.DASHSCOPE_API_BASE = 'https://provider-metrics-smoke.invalid';
process.env.PROVIDER_IDEMPOTENCY_HEADER_DASHSCOPE = 'X-ShopAgent-Metrics-Key';
process.env.PROVIDER_HTTP_MAX_ATTEMPTS = '2';
process.env.PROVIDER_RETRY_BASE_DELAY_MS = '1';
process.env.PROVIDER_RETRY_MAX_DELAY_MS = '1';
process.env.PROVIDER_RETRY_JITTER_RATIO = '0';

const providerRequests = { submit: 0, poll: 0 };
globalThis.fetch = async (_url, init = {}) => {
  const phase = String(init.method ?? 'GET').toUpperCase() === 'POST' ? 'submit' : 'poll';
  providerRequests[phase] += 1;
  if (providerRequests[phase] === 1) {
    return new Response(JSON.stringify({ error: { message: 'temporary unavailable' } }), {
      status: phase === 'submit' ? 503 : 429,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  return new Response(
    JSON.stringify(
      phase === 'submit'
        ? { output: { task_id: 'provider-metrics-video-task' } }
        : {
            output: {
              task_status: 'SUCCEEDED',
              video_url: 'https://provider-metrics-smoke.invalid/result.mp4',
            },
          },
    ),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
};

const prisma = new PrismaClient();
const baseId = BigInt(Date.now()) * 10_000n + BigInt(process.pid % 10_000);
const userId = baseId;
const taskId = baseId + 1n;
const reservationId = baseId + 2n;

try {
  const [feature, model] = await Promise.all([
    prisma.aiFeature.findFirst({ where: { featureCode: 'text_to_video' } }),
    prisma.aiModel.findFirst({
      where: { modelCode: 'wan2.7-t2v', modelType: 'video', status: 'active' },
    }),
  ]);
  assert.ok(feature, 'text_to_video feature is required');
  assert.ok(model, 'An active video model is required');

  const now = new Date();
  await prisma.user.create({
    data: {
      id: userId,
      publicId: `metrics_${userId}`,
      email: `provider-metrics-${userId}@smoke.invalid`,
      passwordHash: 'smoke-only',
      locale: 'en',
      status: 'active',
      shareProgramEnabled: false,
      createdAt: now,
      updatedAt: now,
    },
  });
  await prisma.pointAccount.create({
    data: {
      userId,
      availablePoints: 0n,
      frozenPoints: 0n,
      totalRechargePoints: 0n,
      totalConsumedPoints: 0n,
      version: 0,
      updatedAt: now,
    },
  });
  const task = await prisma.generationTask.create({
    data: {
      id: taskId,
      taskNo: `task_metrics_${taskId}`,
      userId,
      featureId: feature.id,
      selectedModelId: model.id,
      status: 'queued',
      settlementStatus: 'frozen',
      inputData: { prompt: 'provider metrics video smoke' },
      pricingSnapshot: { estimatedPoints: 0 },
      featureSnapshot: {
        featureCode: feature.featureCode,
        modelCode: model.modelCode,
      },
      estimatedPoints: 0n,
      frozenPoints: 0n,
      consumedPoints: 0n,
      progress: 0,
      nsfwMode: false,
      createdAt: now,
      updatedAt: now,
    },
  });
  await prisma.creditReservation.create({
    data: {
      id: reservationId,
      userId,
      taskId,
      reservedPoints: 0n,
      status: 'frozen',
      idempotencyKey: `provider-metrics:${taskId}`,
      createdAt: now,
      updatedAt: now,
    },
  });

  await new ProviderRunner(prisma).execute(task, model);

  const [storedTask, step, calls] = await Promise.all([
    prisma.generationTask.findUnique({ where: { id: taskId } }),
    prisma.taskStep.findFirst({ where: { taskId, stepNo: 1 } }),
    prisma.providerCallLog.findMany({
      where: { taskStepId: { in: await prisma.taskStep
        .findMany({ where: { taskId }, select: { id: true } })
        .then((items) => items.map((item) => item.id)) } },
      orderBy: { createdAt: 'asc' },
    }),
  ]);

  assert.equal(storedTask?.status, 'succeeded');
  assert.equal(step?.status, 'succeeded');
  assert.match(step?.providerTaskId ?? '', /^dashscope_video_/);
  const submitCall = calls.find(
    (call) => call.operation === 'submit' && call.status === 'succeeded',
  );
  assert.ok(submitCall);
  assert.equal(typeof submitCall.requestSummary?.queueWaitMs, 'number');
  assert.equal(typeof submitCall.requestSummary?.concurrencyLimit, 'number');
  assert.equal(submitCall.requestSummary?.distributedConcurrencyEnabled, true);
  assert.equal(submitCall.requestSummary?.distributedConcurrencyAcquired, true);
  assert.equal(typeof submitCall.requestSummary?.globalConcurrencyLimit, 'number');
  assert.equal(typeof submitCall.requestSummary?.globalQueueWaitMs, 'number');
  assert.ok(calls.some((call) => call.operation === 'poll' && call.status === 'succeeded'));
  const httpCalls = calls.filter((call) => call.operation === 'http');
  const submitHttpCalls = httpCalls.filter(
    (call) => call.requestSummary?.phase === 'submit',
  );
  assert.equal(
    new Set(submitHttpCalls.map((call) => call.requestSummary?.requestKey)).size,
    1,
  );
  assert.equal(
    new Set(submitHttpCalls.map((call) => call.requestSummary?.bodyFingerprint)).size,
    1,
  );
  assert.ok(
    submitHttpCalls.every(
      (call) =>
        call.requestSummary?.idempotencyHeaderApplied === true &&
        call.requestSummary?.idempotencyHeaderName === 'X-ShopAgent-Metrics-Key',
    ),
  );
  assert.deepEqual(
    httpCalls
      .sort((a, b) =>
        String(a.requestSummary?.phase).localeCompare(String(b.requestSummary?.phase)) ||
        a.attemptNo - b.attemptNo,
      )
      .map((call) => [call.requestSummary?.phase, call.attemptNo, call.httpStatus, call.status]),
    [
      ['poll', 1, 429, 'failed'],
      ['poll', 2, 200, 'succeeded'],
      ['submit', 1, 503, 'failed'],
      ['submit', 2, 200, 'succeeded'],
    ],
  );
  assert.ok(calls.every((call) => typeof call.latencyMs === 'number'));
  console.log(
    `[PASS] ProviderRunner persisted video submit/poll retries in ${calls.length} metrics`,
  );
} finally {
  const steps = await prisma.taskStep.findMany({ where: { taskId }, select: { id: true } });
  const stepIds = steps.map((step) => step.id);
  if (stepIds.length > 0) {
    await prisma.providerCallLog.deleteMany({ where: { taskStepId: { in: stepIds } } });
  }
  await prisma.work.deleteMany({ where: { taskId } });
  await prisma.pointTransaction.deleteMany({ where: { relatedType: 'task', relatedId: taskId } });
  await prisma.taskStep.deleteMany({ where: { taskId } });
  await prisma.creditReservation.deleteMany({ where: { taskId } });
  await prisma.generationTask.deleteMany({ where: { id: taskId } });
  await prisma.pointAccount.deleteMany({ where: { userId } });
  await prisma.user.deleteMany({ where: { id: userId } });
  await prisma.$disconnect();
  providerConcurrency.close();
}
