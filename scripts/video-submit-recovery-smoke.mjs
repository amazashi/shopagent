#!/usr/bin/env node
import assert from 'node:assert/strict';
import { DashScopeVideoProvider } from '../apps/worker/dist/provider/dashscope-video.provider.js';
import { VolcSeedanceProvider } from '../apps/worker/dist/provider/volc-seedance.provider.js';
import { ApilioVeoProvider } from '../apps/worker/dist/provider/apilio-veo.provider.js';
import {
  createProviderSubmitAudit,
  providerSubmitAuditSummary,
} from '../apps/worker/dist/provider/submit-audit.js';

process.env.DASHSCOPE_API_KEY = 'video-recovery-dashscope';
process.env.DASHSCOPE_API_BASE = 'https://dashscope-video-recovery.invalid';
process.env.VOLCENGINE_API_KEY = 'video-recovery-volc';
process.env.VOLCENGINE_BASE_URL = 'https://volc-video-recovery.invalid/api/v3';
process.env.APILIO_API_KEY = 'video-recovery-apilio';
process.env.APILIO_VIDEO_BASE_URL = 'https://apilio-video-recovery.invalid';
process.env.PROVIDER_IDEMPOTENCY_HEADER_DASHSCOPE = 'X-ShopAgent-DashScope-Key';
process.env.PROVIDER_IDEMPOTENCY_HEADER_VOLC = 'X-ShopAgent-Volc-Key';
process.env.PROVIDER_IDEMPOTENCY_HEADER_APILIO = 'X-ShopAgent-Apilio-Key';
process.env.PROVIDER_HTTP_MAX_ATTEMPTS = '2';
process.env.PROVIDER_RETRY_BASE_DELAY_MS = '1';
process.env.PROVIDER_RETRY_MAX_DELAY_MS = '1';
process.env.PROVIDER_RETRY_JITTER_RATIO = '0';

async function assertLostResponseRecovery({
  provider,
  input,
  idempotencyHeader,
  submitSuccess,
}) {
  const submitCalls = [];
  globalThis.fetch = async (_url, init = {}) => {
    submitCalls.push({
      body: String(init.body ?? ''),
      requestKey: new Headers(init.headers).get(idempotencyHeader),
    });
    if (submitCalls.length === 1) {
      throw new TypeError('simulated connection reset after upstream accepted request');
    }
    return new Response(JSON.stringify(submitSuccess), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  const result = await provider.submit(input);
  assert.equal(submitCalls.length, 2);
  assert.equal(submitCalls[0].body, submitCalls[1].body);
  assert.ok(submitCalls[0].requestKey?.startsWith('shopagent_'));
  assert.equal(submitCalls[0].requestKey, submitCalls[1].requestKey);
  assert.equal(result.callAttempts?.length, 2);
  assert.equal(result.callAttempts?.[0].errorCode, 'NETWORK_ERROR');
  assert.equal(result.callAttempts?.[1].httpStatus, 200);

  const summaries = (result.callAttempts ?? []).map((attempt) => attempt.requestSummary);
  assert.equal(summaries[0].requestKey, summaries[1].requestKey);
  assert.equal(summaries[0].requestKey, submitCalls[0].requestKey);
  assert.equal(summaries[0].bodyFingerprint, summaries[1].bodyFingerprint);
  assert.equal(summaries[0].idempotencyHeaderApplied, true);
  assert.equal(summaries[0].idempotencyHeaderName, idempotencyHeader);
  return summaries[0].requestKey;
}

const cases = [
  {
    provider: new DashScopeVideoProvider(),
    input: {
      taskId: 101n,
      taskStepId: 1001n,
      featureCode: 'text_to_video',
      modelCode: 'wan2.7-t2v',
      provider: 'dashscope',
      providerModelCode: 'wan2.7-t2v',
      input: { prompt: 'dashscope lost response recovery' },
    },
    idempotencyHeader: process.env.PROVIDER_IDEMPOTENCY_HEADER_DASHSCOPE,
    submitSuccess: { output: { task_id: 'dash-recovered-task' } },
  },
  {
    provider: new VolcSeedanceProvider(),
    input: {
      taskId: 102n,
      taskStepId: 1002n,
      featureCode: 'text_to_video',
      modelCode: 'doubao-seedance-2.0-fast',
      provider: 'volc',
      providerModelCode: 'doubao-seedance-2-0-fast-260128',
      input: { prompt: 'seedance lost response recovery' },
    },
    idempotencyHeader: process.env.PROVIDER_IDEMPOTENCY_HEADER_VOLC,
    submitSuccess: { id: 'volc-recovered-task' },
  },
  {
    provider: new ApilioVeoProvider(),
    input: {
      taskId: 103n,
      taskStepId: 1003n,
      featureCode: 'text_to_video',
      modelCode: 'veo3.1-fast',
      provider: 'apilio',
      providerModelCode: 'veo3.1-fast',
      input: { prompt: 'veo lost response recovery' },
    },
    idempotencyHeader: process.env.PROVIDER_IDEMPOTENCY_HEADER_APILIO,
    submitSuccess: { id: 'veo-recovered-task' },
  },
];
const requestKeys = [];
for (const recoveryCase of cases) {
  requestKeys.push(await assertLostResponseRecovery(recoveryCase));
}
assert.equal(new Set(requestKeys).size, 3);

delete process.env.PROVIDER_IDEMPOTENCY_HEADER_DASHSCOPE;
const common = {
  provider: 'dashscope-video',
  model: 'wan2.7-t2v',
  identity: { taskId: 201n, taskStepId: 2001n },
  idempotencyHeaderEnv: 'PROVIDER_IDEMPOTENCY_HEADER_DASHSCOPE',
};
const ordered = createProviderSubmitAudit({
  ...common,
  body: { model: 'wan2.7-t2v', input: { prompt: 'same' }, parameters: { duration: 5 } },
});
const reordered = createProviderSubmitAudit({
  ...common,
  body: { parameters: { duration: 5 }, input: { prompt: 'same' }, model: 'wan2.7-t2v' },
});
assert.equal(ordered.bodyFingerprint, reordered.bodyFingerprint);
assert.equal(ordered.requestKey, reordered.requestKey);
assert.equal(providerSubmitAuditSummary(ordered).idempotencyHeaderApplied, false);

const groupZero = createProviderSubmitAudit({
  ...common,
  identity: { ...common.identity, requestKeySuffix: 'group:0' },
  body: { prompt: 'intentionally identical clip' },
});
const groupOne = createProviderSubmitAudit({
  ...common,
  identity: { ...common.identity, requestKeySuffix: 'group:1' },
  body: { prompt: 'intentionally identical clip' },
});
assert.equal(groupZero.bodyFingerprint, groupOne.bodyFingerprint);
assert.notEqual(groupZero.requestKey, groupOne.requestKey);

console.log('[PASS] async video submit request key audit and lost-response recovery');
