export const KAFKA_TOPIC_AI_TASK = 'ai.task';

export const EVENT_TASK_CREATED = 'ai.task.created.v1';

export type TaskCreatedEnvelope = {
  eventId: string;
  eventType: typeof EVENT_TASK_CREATED;
  eventVersion: 1;
  occurredAt: string;
  traceId: string;
  producer: string;
  data: {
    taskId: string;
    userId: string;
    featureCode: string;
  };
};

export const WORKER_CONSUMER_NAME = 'worker-image';
