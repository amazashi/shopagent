# ShopAgent Worker (TASK-007)

Kafka consumer for `ai.task` topic. Processes `ai.task.created.v1` with mock provider.

## Flow

```text
API POST /tasks
  → generation_tasks (queued) + outbox_events (pending) [same transaction]
OutboxRelay (in API)
  → Kafka topic ai.task
Worker
  → consumed_events idempotency
  → mock generate → generation_tasks (succeeded)
```

## Run

```bash
npm run build:worker
npm run dev:worker
```

Requires MySQL + Kafka (`npm run infra:up`).
