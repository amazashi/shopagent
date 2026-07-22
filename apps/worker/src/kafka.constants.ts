export const KAFKA_TOPIC_AI_TASK = 'ai.task';
export const EVENT_TASK_CREATED = 'ai.task.created.v1';
export const WORKER_CONSUMER_NAME = 'worker-image';

export type TaskCreatedEnvelope = {
  eventId: string;
  eventType: string;
  eventVersion: number;
  occurredAt: string;
  traceId: string;
  producer: string;
  data: {
    taskId: string;
    userId: string;
    featureCode: string;
  };
};
