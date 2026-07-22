#!/usr/bin/env node

/**
 * Offline regression for virtual try-on reference handling.
 * Verifies that ordered role-specific images are sent to /images/edits and that the
 * workflow cannot silently fall back to reference-free generations.
 */
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

process.env.APILIO_API_KEY = 'offline-smoke-key';
process.env.APILIO_BASE_URL = 'https://offline-smoke.invalid/v1';
process.env.APILIO_IMAGE_MODEL = 'gpt-image-2';
process.env.DASHSCOPE_API_KEY = 'offline-dashscope-key';
process.env.DASHSCOPE_API_BASE = 'https://dashscope-smoke.invalid';
process.env.VOLCENGINE_API_KEY = 'offline-volc-key';
process.env.VOLCENGINE_BASE_URL = 'https://volc-smoke.invalid/api/v3';
delete process.env.OPENAI_HK_API_KEY;
delete process.env.IMAGE_API_KEY;
delete process.env.OPENAI_API_KEY;
delete process.env.VIRAL_COPY_IMAGE_MOCK;
delete process.env.VIRAL_CREATE_IMAGE_MOCK;

let editsCalls = 0;
let generationsCalls = 0;
let wanCalls = 0;
let seedreamCalls = 0;

globalThis.fetch = async (url, init = {}) => {
  const target = String(url);
  if (target.includes('multimodal-generation/generation')) {
    const body = JSON.parse(String(init.body));
    const content = body.input.messages[0].content;
    assert.deepEqual(
      content.slice(0, 2).map((item) => item.image),
      ['https://offline-smoke.invalid/person.jpg', 'https://offline-smoke.invalid/garment.png'],
    );
    assert.equal(body.model, 'wan2.7-image-pro');
    wanCalls += 1;
    return new Response(
      JSON.stringify({
        output: { choices: [{ message: { content: [{ image: 'https://offline-smoke.invalid/wan.png' }] } }] },
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  }

  if (target.startsWith('https://volc-smoke.invalid/')) {
    const body = JSON.parse(String(init.body));
    assert.deepEqual(body.image, [
      'https://offline-smoke.invalid/person.jpg',
      'https://offline-smoke.invalid/garment.png',
    ]);
    assert.equal(body.model, 'doubao-seedream-4-5-251128');
    assert.equal(body.size, '1728x2304');
    seedreamCalls += 1;
    return new Response(
      JSON.stringify({ data: [{ url: 'https://offline-smoke.invalid/seedream.png' }] }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  }

  if (target.endsWith('/images/generations')) {
    generationsCalls += 1;
    throw new Error('reference-required try_on must not call generations');
  }

  assert.ok(target.endsWith('/images/edits'));
  assert.equal(init.method, 'POST');
  assert.ok(init.body instanceof FormData);
  assert.equal(init.body.getAll('image[]').length, 4);
  assert.equal(init.body.getAll('image').length, 0);
  assert.equal(init.body.get('model'), 'gpt-image-2');
  editsCalls += 1;

  return new Response(
    JSON.stringify({ data: [{ url: 'https://offline-smoke.invalid/result.png' }] }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );
};

const moduleUrl = pathToFileURL(
  resolve('apps/worker/dist/viral-copy/providers/image-gen.js'),
).href;
const { generateViralCopyImage } = await import(moduleUrl);

const result = await generateViralCopyImage({
  kind: 'character_sheet',
  detail: 'Image 1 is the model, image 2 is clothing, image 3 is an accessory, and image 4 is the background.',
  preferredModelCode: 'gpt-image-2',
  references: [
    {
      bytes: Buffer.from('person'),
      mimeType: 'image/jpeg',
      url: 'https://offline-smoke.invalid/person.jpg',
    },
    {
      bytes: Buffer.from('garment'),
      mimeType: 'image/png',
      url: 'https://offline-smoke.invalid/garment.png',
    },
    {
      bytes: Buffer.from('accessory'),
      mimeType: 'image/png',
      url: 'https://offline-smoke.invalid/accessory.png',
    },
    {
      bytes: Buffer.from('background'),
      mimeType: 'image/jpeg',
      url: 'https://offline-smoke.invalid/background.jpg',
    },
  ],
  requireReferenceEdit: true,
  logTag: 'try_on_reference_smoke',
});

assert.equal(editsCalls, 1);
assert.equal(generationsCalls, 0);
assert.equal(result.usedEdits, true);
assert.equal(result.referenceCount, 4);

const typesModuleUrl = pathToFileURL(resolve('apps/worker/dist/try-on/types.js')).href;
const { buildOrderedRefLabels, createInitialTryOnContext } = await import(typesModuleUrl);
const orderedContext = createInitialTryOnContext({
  modelAssetIds: ['model-1'],
  clothingAssetIds: ['clothing-1'],
  accessoryAssetIds: ['accessory-1'],
  backgroundAssetIds: ['background-1'],
  backgroundEnv: 'Studio',
  requirements: 'Keep all product details.',
});
const orderedRefs = buildOrderedRefLabels(orderedContext);
assert.deepEqual(orderedRefs.orderedAssetIds, [
  'model-1',
  'clothing-1',
  'accessory-1',
  'background-1',
]);
assert.equal(
  orderedRefs.description,
  '图1=角色/模特图；图2=服装图；图3=配饰图；图4=背景图',
);
assert.equal(orderedContext.backgroundEnv, undefined);

const references = [
  {
    bytes: Buffer.from('person'),
    mimeType: 'image/jpeg',
    url: 'https://offline-smoke.invalid/person.jpg',
  },
  {
    bytes: Buffer.from('garment'),
    mimeType: 'image/png',
    url: 'https://offline-smoke.invalid/garment.png',
  },
];

const wanResult = await generateViralCopyImage({
  kind: 'character_sheet',
  detail: 'Put image 2 clothing on image 1 person.',
  preferredModelCode: 'wan2.7-image-pro',
  size: '768x1024',
  references,
  requireReferenceEdit: true,
  logTag: 'try_on_wan_reference_smoke',
});
assert.equal(wanResult.channel, 'dashscope-wan-image');
assert.equal(wanResult.referenceCount, 2);

const seedreamResult = await generateViralCopyImage({
  kind: 'character_sheet',
  detail: 'Put image 2 clothing on image 1 person.',
  preferredModelCode: 'doubao-seedream-4.5',
  size: '768x1024',
  references,
  requireReferenceEdit: true,
  logTag: 'try_on_seedream_reference_smoke',
});
assert.equal(seedreamResult.channel, 'volc-seedream');
assert.equal(seedreamResult.referenceCount, 2);

assert.equal(wanCalls, 1);
assert.equal(seedreamCalls, 1);

console.log('[PASS] try_on sends four ordered role references through images/edits');
console.log('[PASS] try_on preserves model, clothing, accessory, background order');
console.log('[PASS] try_on sends two ordered references through Wan Image');
console.log('[PASS] try_on sends two ordered references through Seedream');
console.log('[PASS] reference-required mode does not fall back to images/generations');
