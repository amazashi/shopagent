#!/usr/bin/env node
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { config as loadEnv } from 'dotenv';
import { WorkerRuntimeSignals } from '../apps/worker/dist/runtime-signals.js';
import { WorkerRuntimeService } from '../apps/api/dist/admin/ops/worker-runtime.service.js';

for (const file of [resolve('apps/api/.env')]) {
  if (existsSync(file)) { loadEnv({ path: file }); break; }
}

const workerId = `runtime-smoke-${process.pid}-${Date.now()}`;
const signals = new WorkerRuntimeSignals('runtime-smoke-group', { workerId });
const runtimeService = new WorkerRuntimeService({
  get(key, fallback) { return process.env[key] ?? fallback; },
});
try {
  await signals.start();
  await signals.connected();
  await signals.groupJoined();
  await signals.rebalancing();
  await signals.groupJoined();
  await signals.messageStarted();
  await signals.messageFinished();

  const body = await runtimeService.status();
  const worker = body.workers.find((item) => item.workerId === workerId);
  assert.ok(worker);
  assert.equal(worker.status, 'running');
  assert.equal(worker.groupJoinCount, 2);
  assert.equal(worker.rebalanceCount, 1);
  assert.equal(worker.processedCount, 1);
  assert.equal(worker.consecutiveFailures, 0);
  console.log('[PASS] Worker Kafka runtime signals persisted and read by Admin service');
} finally {
  await signals.close(true);
  runtimeService.onModuleDestroy();
}
