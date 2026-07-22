#!/usr/bin/env node
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { config as loadEnv } from 'dotenv';
import {
  ProviderConcurrencyBackendError,
  ProviderConcurrencyManager,
  ProviderConcurrencyTimeoutError,
  providerConcurrencySummary,
} from '../apps/worker/dist/provider/concurrency.js';

for (const file of [resolve('apps/api/.env')]) {
  if (existsSync(file)) {
    loadEnv({ path: file });
    break;
  }
}

const modelCode = `distributed-smoke-${process.pid}-${Date.now()}`;
const envSuffix = modelCode.toUpperCase().replace(/[^A-Z0-9]+/g, '_');

process.env.PROVIDER_DISTRIBUTED_CONCURRENCY_ENABLED = 'true';
process.env.PROVIDER_DISTRIBUTED_CONCURRENCY_FAIL_OPEN = 'false';
process.env.PROVIDER_CONCURRENCY_QUEUE_TIMEOUT_MS = '180';
process.env.PROVIDER_DISTRIBUTED_CONCURRENCY_LEASE_TTL_MS = '300';
process.env.PROVIDER_DISTRIBUTED_CONCURRENCY_POLL_MS = '20';
process.env[`PROVIDER_CONCURRENCY_${envSuffix}`] = '2';
process.env[`PROVIDER_GLOBAL_CONCURRENCY_${envSuffix}`] = '1';

const holderManager = new ProviderConcurrencyManager();
const contenderManager = new ProviderConcurrencyManager();
let holderLease;
let recoveredLease;

try {
  holderLease = await holderManager.acquire({
    provider: 'distributed-smoke',
    modelCode,
    modelType: 'video',
  });
  assert.equal(holderLease.distributedEnabled, true);
  assert.equal(holderLease.distributedAcquired, true);
  assert.equal(holderLease.globalLimit, 1);
  assert.equal(providerConcurrencySummary(holderLease).globalLeaseTtlMs, 300);

  // Hold longer than one TTL. Renewal must prevent a second Worker manager
  // from entering the same Provider/model global slot.
  await new Promise((resolve) => setTimeout(resolve, 650));
  await assert.rejects(
    contenderManager.acquire({
      provider: 'distributed-smoke',
      modelCode,
      modelType: 'video',
    }),
    ProviderConcurrencyTimeoutError,
  );

  await holderLease.release();
  holderLease = undefined;
  process.env.PROVIDER_CONCURRENCY_QUEUE_TIMEOUT_MS = '1000';
  const afterRelease = await contenderManager.acquire({
    provider: 'distributed-smoke',
    modelCode,
    modelType: 'video',
  });
  assert.equal(afterRelease.distributedAcquired, true);
  await afterRelease.release();

  // Simulate a Worker crash: stop renewals and disconnect without releasing
  // the Redis member. Another manager must recover the slot after lease TTL.
  const crashedManager = new ProviderConcurrencyManager();
  const crashedLease = await crashedManager.acquire({
    provider: 'distributed-smoke',
    modelCode,
    modelType: 'video',
  });
  assert.equal(crashedLease.distributedAcquired, true);
  crashedManager.close();

  const recoveryStartedAt = Date.now();
  recoveredLease = await contenderManager.acquire({
    provider: 'distributed-smoke',
    modelCode,
    modelType: 'video',
  });
  assert.equal(recoveredLease.distributedAcquired, true);
  assert.ok(Date.now() - recoveryStartedAt >= 150);

  console.log('[PASS] Redis Provider global quota, renewal and crash TTL recovery');
} finally {
  await holderLease?.release();
  await recoveredLease?.release();
  holderManager.close();
  contenderManager.close();
}

process.env.REDIS_PORT = '1';
process.env.PROVIDER_DISTRIBUTED_CONCURRENCY_REDIS_TIMEOUT_MS = '100';
process.env.PROVIDER_CONCURRENCY_QUEUE_TIMEOUT_MS = '300';
process.env.PROVIDER_DISTRIBUTED_CONCURRENCY_FAIL_OPEN = 'true';
const failOpenManager = new ProviderConcurrencyManager();
const degradedLease = await failOpenManager.acquire({
  provider: 'distributed-smoke',
  modelCode: `${modelCode}-fail-open`,
  modelType: 'video',
});
assert.equal(degradedLease.distributedEnabled, true);
assert.equal(degradedLease.distributedAcquired, false);
await degradedLease.release();
failOpenManager.close();

process.env.PROVIDER_DISTRIBUTED_CONCURRENCY_FAIL_OPEN = 'false';
const failClosedManager = new ProviderConcurrencyManager();
await assert.rejects(
  failClosedManager.acquire({
    provider: 'distributed-smoke',
    modelCode: `${modelCode}-fail-closed`,
    modelType: 'video',
  }),
  ProviderConcurrencyBackendError,
);
failClosedManager.close();

console.log('[PASS] Redis Provider concurrency fail-open and fail-closed modes');
