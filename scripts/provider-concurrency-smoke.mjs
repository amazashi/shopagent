#!/usr/bin/env node
import assert from 'node:assert/strict';
import {
  ProviderConcurrencyManager,
  ProviderConcurrencyTimeoutError,
} from '../apps/worker/dist/provider/concurrency.js';

process.env.PROVIDER_CONCURRENCY_SMOKE_MODEL = '2';
process.env.PROVIDER_CONCURRENCY_QUEUE_TIMEOUT_MS = '1000';
process.env.PROVIDER_DISTRIBUTED_CONCURRENCY_ENABLED = 'false';

const manager = new ProviderConcurrencyManager();
let active = 0;
let maxActive = 0;

await Promise.all(
  Array.from({ length: 5 }, async (_, index) => {
    const lease = await manager.acquire({
      provider: 'smoke',
      modelCode: 'smoke-model',
      modelType: 'image',
    });
    try {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise((resolve) => setTimeout(resolve, 40 + index));
    } finally {
      active -= 1;
      await lease.release();
    }
  }),
);

assert.equal(maxActive, 2);

process.env.PROVIDER_CONCURRENCY_TIMEOUT_MODEL = '1';
process.env.PROVIDER_CONCURRENCY_QUEUE_TIMEOUT_MS = '20';
const timeoutManager = new ProviderConcurrencyManager();
const held = await timeoutManager.acquire({
  provider: 'smoke',
  modelCode: 'timeout-model',
  modelType: 'image',
});
await assert.rejects(
  timeoutManager.acquire({
    provider: 'smoke',
    modelCode: 'timeout-model',
    modelType: 'image',
  }),
  ProviderConcurrencyTimeoutError,
);
await held.release();

console.log('[PASS] Provider model concurrency limit and queue timeout');
