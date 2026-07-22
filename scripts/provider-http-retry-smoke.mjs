#!/usr/bin/env node
import assert from 'node:assert/strict';
import {
  fetchWithProviderRetry,
  ProviderHttpRetryError,
} from '../apps/worker/dist/provider/http-retry.js';

process.env.PROVIDER_HTTP_MAX_ATTEMPTS = '2';
process.env.PROVIDER_RETRY_BASE_DELAY_MS = '1';
process.env.PROVIDER_RETRY_MAX_DELAY_MS = '2';
process.env.PROVIDER_RETRY_JITTER_RATIO = '0';

async function runSequence(sequence) {
  const attempts = [];
  let calls = 0;
  globalThis.fetch = async () => {
    const item = sequence[calls++];
    if (item instanceof Error) throw item;
    return item;
  };
  const response = await fetchWithProviderRetry(
    'https://provider-retry-smoke.invalid',
    { method: 'POST', body: '{}' },
    {
      timeoutMs: 1_000,
      requestSummary: { channel: 'smoke' },
      onAttempt: (attempt) => attempts.push(attempt),
    },
  );
  return { response, attempts, calls };
}

const rateLimited = await runSequence([
  new Response('{}', { status: 429, headers: { 'Retry-After': '0' } }),
  new Response('{}', { status: 200 }),
]);
assert.equal(rateLimited.response.status, 200);
assert.equal(rateLimited.calls, 2);
assert.deepEqual(
  rateLimited.attempts.map((attempt) => [attempt.httpStatus, attempt.retryable]),
  [[429, true], [200, false]],
);

const unavailable = await runSequence([
  new Response('{}', { status: 503 }),
  new Response('{}', { status: 200 }),
]);
assert.equal(unavailable.response.status, 200);
assert.equal(unavailable.calls, 2);

const badRequest = await runSequence([new Response('{}', { status: 400 })]);
assert.equal(badRequest.response.status, 400);
assert.equal(badRequest.calls, 1);
assert.equal(badRequest.attempts[0].retryable, false);

const networkRecovery = await runSequence([
  new TypeError('socket reset'),
  new Response('{}', { status: 200 }),
]);
assert.equal(networkRecovery.response.status, 200);
assert.equal(networkRecovery.calls, 2);
assert.equal(networkRecovery.attempts[0].errorCode, 'NETWORK_ERROR');

const failedAttempts = [];
let failureCalls = 0;
globalThis.fetch = async () => {
  failureCalls += 1;
  throw new TypeError('connection refused');
};
await assert.rejects(
  fetchWithProviderRetry(
    'https://provider-retry-smoke.invalid',
    { method: 'POST' },
    {
      timeoutMs: 1_000,
      onAttempt: (attempt) => failedAttempts.push(attempt),
    },
  ),
  ProviderHttpRetryError,
);
assert.equal(failureCalls, 2);
assert.equal(failedAttempts.length, 2);

console.log('[PASS] Provider HTTP retries 429, 5xx and network errors only');
