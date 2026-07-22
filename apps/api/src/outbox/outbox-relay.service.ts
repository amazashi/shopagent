import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Kafka, Producer } from 'kafkajs';
import { PrismaService } from '../database/prisma.service';

@Injectable()
export class OutboxRelayService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OutboxRelayService.name);
  private producer: Producer | null = null;
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  async onModuleInit() {
    const enabled = this.config.get<string>('OUTBOX_RELAY_ENABLED', 'true') === 'true';
    if (!enabled) {
      this.logger.log('Outbox relay disabled (OUTBOX_RELAY_ENABLED=false)');
      return;
    }

    this.timer = setInterval(() => {
      void this.tick();
    }, 2000);
    void this.ensureProducer();
  }

  private async ensureProducer() {
    if (this.producer) return;
    const brokers = this.config
      .get<string>('KAFKA_BROKERS', '127.0.0.1:9094')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);

    try {
      const kafka = new Kafka({ clientId: 'shopagent-outbox-relay', brokers });
      this.producer = kafka.producer();
      await this.producer.connect();
      this.logger.log(`Outbox relay connected to Kafka (${brokers.join(', ')})`);
    } catch (error) {
      this.logger.warn(
        `Outbox relay waiting for Kafka: ${error instanceof Error ? error.message : error}`,
      );
      this.producer = null;
    }
  }

  async onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    if (this.producer) await this.producer.disconnect();
  }

  private async tick() {
    if (this.running) return;
    this.running = true;
    try {
      await this.ensureProducer();
      if (!this.producer) return;

      const rows = await this.prisma.outboxEvent.findMany({
        where: {
          status: 'pending',
          availableAt: { lte: new Date() },
        },
        orderBy: { createdAt: 'asc' },
        take: 20,
      });

      for (const row of rows) {
        await this.producer.send({
          topic: row.topic,
          messages: [
            {
              key: row.messageKey,
              value: JSON.stringify(row.payload),
            },
          ],
        });

        await this.prisma.outboxEvent.update({
          where: { id: row.id },
          data: {
            status: 'published',
            publishedAt: new Date(),
            updatedAt: new Date(),
          },
        });
      }
    } catch (error) {
      this.logger.error('Outbox relay tick failed', error instanceof Error ? error.stack : error);
    } finally {
      this.running = false;
    }
  }
}
