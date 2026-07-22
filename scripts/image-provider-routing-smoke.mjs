#!/usr/bin/env node

/** Offline routing/protocol regression for Wan Image and Seedream adapters. */
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

process.env.PROVIDER_DEFAULT = 'auto';
process.env.DASHSCOPE_API_KEY = 'offline-dashscope-key';
process.env.DASHSCOPE_API_BASE = 'https://dashscope-smoke.invalid';
process.env.VOLCENGINE_API_KEY = 'offline-volc-key';
process.env.VOLCENGINE_BASE_URL = 'https://volc-smoke.invalid/api/v3';
process.env.APILIO_API_KEY = 'offline-apilio-key';
process.env.APILIO_BASE_URL = 'https://apilio-smoke.invalid/v1';

const calls = [];
const references = [
  {
    bytes: Buffer.from('image-one'),
    mimeType: 'image/jpeg',
    url: 'https://smoke.invalid/one.jpg',
  },
  {
    bytes: Buffer.from('image-two'),
    mimeType: 'image/png',
    url: 'https://smoke.invalid/two.png',
  },
];
globalThis.fetch = async (url, init = {}) => {
  const target = String(url);
  if (init.body instanceof FormData) {
    calls.push({ target, form: init.body });
    assert.ok(target.endsWith('/images/edits'));
    assert.equal(init.body.getAll('image').length, 1);
    assert.equal(init.body.get('model'), 'gpt-image-2');
    return new Response(
      JSON.stringify({ data: [{ url: 'https://smoke.invalid/gpt-edit.png' }] }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  }
  const body = JSON.parse(String(init.body));
  calls.push({ target, body });

  if (target.includes('multimodal-generation/generation')) {
    assert.equal(body.model, 'wan2.7-image-pro');
    assert.equal(body.parameters.size, '1K');
    assert.deepEqual(
      body.input.messages[0].content.slice(0, 2).map((item) => item.image),
      references.map((item) => item.url),
    );
    return new Response(
      JSON.stringify({
        output: {
          choices: [
            { message: { content: [{ image: 'https://smoke.invalid/wan.png' }] } },
          ],
        },
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  }

  assert.ok(target.endsWith('/images/generations'));
  assert.equal(body.model, 'doubao-seedream-4-5-251128');
  assert.equal(body.size, '2048x2048');
  assert.deepEqual(body.image, references.map((item) => item.url));
  return new Response(
    JSON.stringify({ data: [{ url: 'https://smoke.invalid/seedream.png' }] }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );
};

const registryUrl = pathToFileURL(resolve('apps/worker/dist/provider/registry.js')).href;
const videoUrl = pathToFileURL(resolve('apps/worker/dist/provider/dashscope-video.js')).href;
const { ProviderRegistry } = await import(registryUrl);
const { looksLikeDashScopeVideoModel } = await import(videoUrl);
const registry = new ProviderRegistry();

assert.equal(looksLikeDashScopeVideoModel('wan2.7-image-pro', 'dashscope'), false);

const wan = registry.resolveForModel({
  provider: 'dashscope',
  modelCode: 'wan2.7-image-pro',
  providerModelCode: 'wan2.7-image-pro',
});
assert.equal(wan.name, 'dashscope-wan-image');
const wanJob = await wan.submit({
  taskId: 1n,
  featureCode: 'reference_image',
  modelCode: 'wan2.7-image-pro',
  provider: 'dashscope',
  providerModelCode: 'wan2.7-image-pro',
  input: {
    prompt: 'combine references',
    resolution: '1024x1024',
    aspectRatio: '1:1',
    __imageReferences: references,
  },
});
const wanResult = await wan.poll(wanJob.providerTaskId);
assert.equal(wanResult.status, 'succeeded');
assert.equal(wanResult.outputs?.[0]?.url, 'https://smoke.invalid/wan.png');
assert.equal(wanResult.callAttempts?.length, 1);

const seedream = registry.resolveForModel({
  provider: 'volc',
  modelCode: 'doubao-seedream-4.5',
  providerModelCode: 'doubao-seedream-4-5-251128',
});
assert.equal(seedream.name, 'volc-seedream');
const seedreamJob = await seedream.submit({
  taskId: 2n,
  featureCode: 'reference_image',
  modelCode: 'doubao-seedream-4.5',
  provider: 'volc',
  providerModelCode: 'doubao-seedream-4-5-251128',
  input: {
    prompt: 'edit reference',
    resolution: '2048x2048',
    aspectRatio: '1:1',
    __imageReferences: references,
  },
});
const seedreamResult = await seedream.poll(seedreamJob.providerTaskId);
assert.equal(seedreamResult.status, 'succeeded');
assert.equal(seedreamResult.outputs?.[0]?.url, 'https://smoke.invalid/seedream.png');
assert.equal(seedreamResult.callAttempts?.length, 1);

const gpt = registry.resolveForModel({
  provider: 'apilio',
  modelCode: 'gpt-image-2',
  providerModelCode: 'gpt-image-2',
});
assert.equal(gpt.name, 'openai');
const gptJob = await gpt.submit({
  taskId: 3n,
  featureCode: 'image_edit',
  modelCode: 'gpt-image-2',
  provider: 'apilio',
  providerModelCode: 'gpt-image-2',
  input: {
    prompt: 'edit the first image',
    resolution: '1024x1024',
    __imageReferences: references.slice(0, 1),
  },
});
const gptResult = await gpt.poll(gptJob.providerTaskId);
assert.equal(gptResult.status, 'succeeded');
assert.equal(gptResult.outputs?.[0]?.url, 'https://smoke.invalid/gpt-edit.png');
assert.equal(gptResult.callAttempts?.length, 1);

assert.equal(calls.length, 3);
console.log('[PASS] wan2.7-image-pro routes to DashScope image protocol');
console.log('[PASS] doubao-seedream-4.5 routes to Volc Seedream image protocol');
console.log('[PASS] gpt-image-2 image_edit routes to multipart images/edits');
