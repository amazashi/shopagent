import { Injectable } from '@nestjs/common';
import { Prisma } from '@shopagent/database';
import { PrismaService } from '../database/prisma.service';
import { nextSnowflakeId } from '../common/id.util';
import { EVENT_TASK_CREATED, KAFKA_TOPIC_AI_TASK, type TaskCreatedEnvelope } from '../events/kafka.constants';
import { createRequestId } from '../common/request-id.util';

@Injectable()
export class OutboxService {
  constructor(private readonly prisma: PrismaService) {}

  async enqueueTaskCreated(input: {
    taskId: bigint;
    userId: bigint;
    featureCode: string;
    traceId?: string;
  }) {
    const now = new Date();
    const eventId = `evt_${nextSnowflakeId()}`;
    const envelope: TaskCreatedEnvelope = {
      eventId,
      eventType: EVENT_TASK_CREATED,
      eventVersion: 1,
      occurredAt: now.toISOString(),
      traceId: input.traceId ?? createRequestId(),
      producer: 'shopagent-api',
      data: {
        taskId: input.taskId.toString(),
        userId: input.userId.toString(),
        featureCode: input.featureCode,
      },
    };

    await this.prisma.outboxEvent.create({
      data: {
        id: nextSnowflakeId(),
        eventId,
        aggregateType: 'generation_task',
        aggregateId: input.taskId.toString(),
        topic: KAFKA_TOPIC_AI_TASK,
        messageKey: input.taskId.toString(),
        payload: envelope as unknown as Prisma.InputJsonValue,
        status: 'pending',
        availableAt: now,
        createdAt: now,
        updatedAt: now,
      },
    });

    return envelope;
  }

  buildTaskCreatedEnvelope(input: {
    taskId: bigint;
    userId: bigint;
    featureCode: string;
    traceId?: string;
  }) {
    const now = new Date();
    const eventId = `evt_${nextSnowflakeId()}`;
    const envelope: TaskCreatedEnvelope = {
      eventId,
      eventType: EVENT_TASK_CREATED,
      eventVersion: 1,
      occurredAt: now.toISOString(),
      traceId: input.traceId ?? createRequestId(),
      producer: 'shopagent-api',
      data: {
        taskId: input.taskId.toString(),
        userId: input.userId.toString(),
        featureCode: input.featureCode,
      },
    };

    return {
      now,
      eventId,
      envelope,
      record: {
        id: nextSnowflakeId(),
        eventId,
        aggregateType: 'generation_task',
        aggregateId: input.taskId.toString(),
        topic: KAFKA_TOPIC_AI_TASK,
        messageKey: input.taskId.toString(),
        payload: envelope as unknown as Prisma.InputJsonValue,
        status: 'pending',
        availableAt: now,
        createdAt: now,
        updatedAt: now,
      },
    };
  }
}
