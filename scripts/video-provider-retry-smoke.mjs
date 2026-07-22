#!/usr/bin/env node
import assert from 'node:assert/strict';
import { DashScopeVideoProvider } from '../apps/worker/dist/provider/dashscope-video.provider.js';
import { VolcSeedanceProvider } from '../apps/worker/dist/provider/volc-seedance.provider.js';
import { ApilioVeoProvider } from '../apps/worker/dist/provider/apilio-veo.provider.js';
import { ProviderHttpStatusError } from '../apps/worker/dist/provider/http-retry.js';

process.env.DASHSCOPE_API_KEY = 'video-retry-dashscope';
process.env.DASHSCOPE_API_BASE = 'https://dashscope-video-retry.invalid';
process.env.VOLCENGINE_API_KEY = 'video-retry-volc';
process.env.VOLCENGINE_BASE_URL = 'https://volc-video-retry.invalid/api/v3';
process.env.APILIO_API_KEY = 'video-retry-apilio';
process.env.APILIO_VIDEO_BASE_URL = 'https://apilio-video-retry.invalid';
process.env.PROVIDER_HTTP_MAX_ATTEMPTS = '2';
process.env.PROVIDER_RETRY_BASE_DELAY_MS = '1';
process.env.PROVIDER_RETRY_MAX_DELAY_MS = '1';
process.env.PROVIDER_RETRY_JITTER_RATIO = '0';

async function runAdapter({ provider, input, submitSuccess, pollSuccess }) {
  const calls = [];
  const counts = { submit: 0, poll: 0 };
  globalThis.fetch = async (url, init = {}) => {
    const phase = String(init.method ?? 'GET').toUpperCase() === 'POST' ? 'submit' : 'poll';
    counts[phase] += 1;
    calls.push({ url: String(url), phase });
    if (counts[phase] === 1) {
      return new Response(JSON.stringify({ message: 'temporary unavailable' }), {
        status: phase === 'submit' ? 503 : 429,
        headers: { 'Content-Type': 'application/json', 'Retry-After': '0' },
      });
    }
    return new Response(JSON.stringify(phase === 'submit' ? submitSuccess : pollSuccess), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  const submitted = await provider.submit(input);
  assert.deepEqual(
    submitted.callAttempts?.map((attempt) => attempt.httpStatus),
    [503, 200],
  );
  const polled = await provider.poll(submitted.providerTaskId);
  assert.equal(polled.status, 'succeeded');
  assert.deepEqual(
    polled.callAttempts?.map((attempt) => attempt.httpStatus),
    [429, 200],
  );
  assert.equal(calls.length, 4);
}

await runAdapter({
  provider: new DashScopeVideoProvider(),
  input: {
    taskId: 1n,
    featureCode: 'text_to_video',
    modelCode: 'wan2.7-t2v',
    provider: 'dashscope',
    providerModelCode: 'wan2.7-t2v',
    input: { prompt: 'dashscope retry smoke' },
  },
  submitSuccess: { output: { task_id: 'dash-task' } },
  pollSuccess: {
    output: {
      task_status: 'SUCCEEDED',
      video_url: 'https://video-retry.invalid/dash.mp4',
    },
  },
});

await runAdapter({
  provider: new VolcSeedanceProvider(),
  input: {
    taskId: 2n,
    featureCode: 'text_to_video',
    modelCode: 'doubao-seedance-2.0-fast',
    provider: 'volc',
    providerModelCode: 'doubao-seedance-2-0-fast-260128',
    input: { prompt: 'seedance retry smoke' },
  },
  submitSuccess: { id: 'volc-task' },
  pollSuccess: {
    status: 'SUCCEEDED',
    content: { video_url: 'https://video-retry.invalid/volc.mp4' },
  },
});

await runAdapter({
  provider: new ApilioVeoProvider(),
  input: {
    taskId: 3n,
    featureCode: 'text_to_video',
    modelCode: 'veo3.1-fast',
    provider: 'apilio',
    providerModelCode: 'veo3.1-fast',
    input: { prompt: 'veo retry smoke' },
  },
  submitSuccess: { id: 'veo-task' },
  pollSuccess: {
    status: 'completed',
    video_url: 'https://video-retry.invalid/veo.mp4',
  },
});

let rejectedCalls = 0;
globalThis.fetch = async () => {
  rejectedCalls += 1;
  return new Response(JSON.stringify({ message: 'invalid parameter' }), {
    status: 400,
    headers: { 'Content-Type': 'application/json' },
  });
};
await assert.rejects(
  new DashScopeVideoProvider().submit({
    taskId: 4n,
    featureCode: 'text_to_video',
    modelCode: 'wan2.7-t2v',
    provider: 'dashscope',
    providerModelCode: 'wan2.7-t2v',
    input: { prompt: 'nonretryable smoke' },
  }),
  (error) =>
    error instanceof ProviderHttpStatusError &&
    error.code === 'PROVIDER_REJECTED' &&
    error.callAttempts.length === 1,
);
assert.equal(rejectedCalls, 1);

console.log('[PASS] Wan, Seedance and Veo video submit/poll transient retries');
