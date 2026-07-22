#!/usr/bin/env node

/**
 * API → Outbox/Kafka → Worker → provider → OSS → Works E2E harness.
 *
 * Safe default: preflight only. Set CORE_E2E_EXECUTE=true to create a billable
 * generation task. Select a case with CORE_E2E_CASE.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const baseUrl = (process.env.API_E2E_BASE_URL || 'http://127.0.0.1:5321').replace(/\/$/, '');
const email = process.env.API_SMOKE_EMAIL || 'demo@shopagent.test';
const password = process.env.API_SMOKE_PASSWORD || '123456';
const selectedCase = process.env.CORE_E2E_CASE || 'text_to_image';
const execute = process.env.CORE_E2E_EXECUTE === 'true';
const timeoutMs = Number(process.env.CORE_E2E_TIMEOUT_MS || 10 * 60_000);
const runId = `${selectedCase}_${Date.now()}`;
const outputDir = resolve('test/outputs/core-e2e');

function idsFromEnv(name) {
  return (process.env[name] || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

const cases = {
  text_to_image: {
    featureCode: 'text_to_image',
    modelCode: process.env.CORE_E2E_IMAGE_MODEL || 'gpt-image-2',
    input: {
      prompt:
        process.env.CORE_E2E_PROMPT ||
        `E2E ${runId}: a white ceramic coffee mug on a clean studio background, ecommerce product photo`,
      resolution: '1024x1024',
      aspectRatio: '1:1',
    },
  },
  image_edit: {
    featureCode: 'image_edit',
    modelCode: process.env.CORE_E2E_IMAGE_MODEL || 'gpt-image-2',
    required: ['CORE_E2E_IMAGE_ASSET_ID'],
    input: {
      prompt:
        process.env.CORE_E2E_PROMPT ||
        `E2E ${runId}: preserve the subject and replace only the background with a clean light gray studio backdrop`,
      imageAssetId: process.env.CORE_E2E_IMAGE_ASSET_ID || '',
      resolution: 'Standard',
      quantity: 1,
    },
  },
  reference_image: {
    featureCode: 'reference_image',
    modelCode: process.env.CORE_E2E_IMAGE_MODEL || 'gpt-image-2',
    required: ['CORE_E2E_IMAGE_ASSET_IDS'],
    input: {
      prompt:
        process.env.CORE_E2E_PROMPT ||
        `E2E ${runId}: combine the references into one coherent commercial studio image`,
      imageAssetIds: idsFromEnv('CORE_E2E_IMAGE_ASSET_IDS'),
      resolution: 'Standard',
      aspectRatio: '1:1',
      quantity: 1,
    },
  },
  text_to_video: {
    featureCode: 'text_to_video',
    modelCode: process.env.CORE_E2E_VIDEO_MODEL || 'wan2.7-t2v',
    input: {
      prompt:
        process.env.CORE_E2E_PROMPT ||
        `E2E ${runId}: a ceramic coffee mug rotating slowly on a studio turntable`,
      duration: 5,
      resolution: '720P',
      aspectRatio: '16:9',
    },
  },
  image_to_video: {
    featureCode: 'image_to_video',
    modelCode: process.env.CORE_E2E_VIDEO_MODEL || 'wan2.7-t2v',
    required: ['CORE_E2E_IMAGE_ASSET_IDS'],
    input: {
      prompt:
        process.env.CORE_E2E_PROMPT ||
        `E2E ${runId}: slowly rotate the product while preserving its exact appearance`,
      frameAssetIds: idsFromEnv('CORE_E2E_IMAGE_ASSET_IDS').slice(0, 2),
      duration: 5,
      resolution: '720P',
      aspectRatio: '16:9',
    },
  },
  reference_video: {
    featureCode: 'reference_video',
    modelCode: process.env.CORE_E2E_VIDEO_MODEL || 'wan2.7-t2v',
    required: ['CORE_E2E_IMAGE_ASSET_IDS'],
    input: {
      prompt:
        process.env.CORE_E2E_PROMPT ||
        `E2E ${runId}: create a short commercial shot matching the reference product`,
      referenceImageAssetIds: idsFromEnv('CORE_E2E_IMAGE_ASSET_IDS').slice(0, 4),
      duration: 5,
      resolution: '720P',
      aspectRatio: '16:9',
    },
  },
  image_set: {
    featureCode: 'image_set',
    modelCode: process.env.CORE_E2E_IMAGE_MODEL || 'gpt-image-2',
    required: ['CORE_E2E_PRODUCT_ASSET_IDS'],
    input: {
      prompt: process.env.CORE_E2E_PROMPT || `E2E ${runId}: clean Amazon product listing`,
      productAssetIds: idsFromEnv('CORE_E2E_PRODUCT_ASSET_IDS'),
      imageTypes: ['Main Image'],
      platform: 'Amazon',
      region: 'United States',
      language: 'English',
      aspectRatio: '1:1',
    },
  },
  try_on: {
    featureCode: 'try_on',
    modelCode: process.env.CORE_E2E_IMAGE_MODEL || 'gpt-image-2',
    required: ['CORE_E2E_PRODUCT_ASSET_IDS', 'CORE_E2E_CHARACTER_ASSET_IDS'],
    input: {
      requirements:
        process.env.CORE_E2E_PROMPT || `E2E ${runId}: studio fashion try-on`,
      clothingAssetIds: idsFromEnv('CORE_E2E_PRODUCT_ASSET_IDS'),
      accessoryAssetIds: idsFromEnv('CORE_E2E_ACCESSORY_ASSET_IDS'),
      backgroundAssetIds: idsFromEnv('CORE_E2E_BACKGROUND_ASSET_IDS').slice(0, 1),
      modelAssetIds: idsFromEnv('CORE_E2E_CHARACTER_ASSET_IDS'),
      backgroundEnv:
        idsFromEnv('CORE_E2E_BACKGROUND_ASSET_IDS').length === 0
          ? process.env.CORE_E2E_BACKGROUND_ENV || undefined
          : undefined,
      pose: process.env.CORE_E2E_POSE || 'Standing',
      aspectRatio: '3:4',
      nsfw: process.env.CORE_E2E_NSFW === 'true',
    },
  },
  viral_create: {
    featureCode: 'viral_create',
    modelCode: process.env.CORE_E2E_VIDEO_MODEL || 'wan2.7-t2v',
    required: ['CORE_E2E_PRODUCT_ASSET_IDS'],
    input: {
      prompt: process.env.CORE_E2E_PROMPT || `E2E ${runId}: concise product recommendation video`,
      productAssetIds: idsFromEnv('CORE_E2E_PRODUCT_ASSET_IDS'),
      characterAssetIds: idsFromEnv('CORE_E2E_CHARACTER_ASSET_IDS'),
      duration: 10,
      resolution: '720P',
      aspectRatio: '9:16',
      language: 'English',
      region: 'United States',
      disableCharacters: process.env.CORE_E2E_DISABLE_CHARACTERS !== 'false',
    },
  },
  viral_copy: {
    featureCode: 'viral_copy',
    modelCode: process.env.CORE_E2E_VIDEO_MODEL || 'wan2.7-t2v',
    required: ['CORE_E2E_VIDEO_ASSET_ID', 'CORE_E2E_PRODUCT_ASSET_IDS'],
    input: {
      prompt: process.env.CORE_E2E_PROMPT || `E2E ${runId}: reproduce structure for the product`,
      videoAssetId: process.env.CORE_E2E_VIDEO_ASSET_ID || '',
      productAssetIds: idsFromEnv('CORE_E2E_PRODUCT_ASSET_IDS'),
      characterAssetIds: idsFromEnv('CORE_E2E_CHARACTER_ASSET_IDS'),
      duration: 10,
      resolution: '720P',
      aspectRatio: '9:16',
      language: 'English',
      region: 'United States',
    },
  },
  translate: {
    featureCode: 'translate',
    modelCode: process.env.CORE_E2E_TRANSLATE_MODEL || 'soundview-translate',
    required: ['CORE_E2E_VIDEO_ASSET_ID'],
    input: {
      videoAssetId: process.env.CORE_E2E_VIDEO_ASSET_ID || '',
      sourceLanguage: process.env.CORE_E2E_SOURCE_LANGUAGE || 'zh',
      targetLanguage: process.env.CORE_E2E_TARGET_LANGUAGE || 'en',
      lipSync: true,
    },
  },
  video_edit: {
    featureCode: 'video_edit',
    modelCode: process.env.CORE_E2E_ERASE_MODEL || 'soundview-erase',
    required: ['CORE_E2E_VIDEO_ASSET_ID'],
    input: {
      prompt: process.env.CORE_E2E_PROMPT || `E2E ${runId}: remove visible subtitles`,
      videoAssetId: process.env.CORE_E2E_VIDEO_ASSET_ID || '',
      referenceImageAssetIds: [],
      magicEraser: true,
    },
  },
  digital_human_text: {
    featureCode: 'digital_human',
    modelCode: process.env.CORE_E2E_DIGITAL_HUMAN_MODEL || 'hifly-digital-human',
    required: ['CORE_E2E_AVATAR_ID', 'CORE_E2E_VOICE_ID'],
    input: {
      mode: 'text',
      script: process.env.CORE_E2E_PROMPT || '您好，欢迎体验 ShopAgent 数字人。',
      avatarId: process.env.CORE_E2E_AVATAR_ID || '',
      voiceId: process.env.CORE_E2E_VOICE_ID || '',
      subtitlesEnabled: true,
      hiflySubtitle: {
        st_show: 1,
        st_font_name: '抖音美好体',
        st_font_size: 18,
        st_primary_color: '#ffffff',
        st_outline_color: '#000000',
        st_width: 600,
        st_height: 100,
        st_pos_x: 60,
        st_pos_y: 900,
      },
    },
  },
  digital_human_audio: {
    featureCode: 'digital_human',
    modelCode: process.env.CORE_E2E_DIGITAL_HUMAN_MODEL || 'hifly-digital-human',
    required: ['CORE_E2E_AUDIO_ASSET_ID', 'CORE_E2E_AVATAR_ID'],
    input: {
      mode: 'audio',
      audioAssetId: process.env.CORE_E2E_AUDIO_ASSET_ID || '',
      avatarId: process.env.CORE_E2E_AVATAR_ID || '',
    },
  },
  avatar_create: {
    featureCode: 'avatar_create',
    modelCode: process.env.CORE_E2E_AVATAR_TRAIN_MODEL || 'hifly-avatar-create',
    required: ['CORE_E2E_AVATAR_ASSET_ID'],
    input: {
      name: process.env.CORE_E2E_RESOURCE_NAME || `Avatar ${Date.now().toString().slice(-6)}`,
      videoAssetId: process.env.CORE_E2E_AVATAR_ASSET_ID || '',
    },
  },
  voice_clone: {
    featureCode: 'voice_clone',
    modelCode: process.env.CORE_E2E_VOICE_CLONE_MODEL || 'hifly-voice-clone',
    required: ['CORE_E2E_AUDIO_ASSET_ID'],
    input: {
      name: process.env.CORE_E2E_RESOURCE_NAME || `Voice ${Date.now().toString().slice(-6)}`,
      audioAssetId: process.env.CORE_E2E_AUDIO_ASSET_ID || '',
      languages: process.env.CORE_E2E_VOICE_LANGUAGE || 'zh',
    },
  },
};

const scenario = cases[selectedCase];
if (!scenario) {
  console.error(`Unknown CORE_E2E_CASE=${selectedCase}. Available: ${Object.keys(cases).join(', ')}`);
  process.exit(1);
}

const report = {
  runId,
  case: selectedCase,
  execute,
  startedAt: new Date().toISOString(),
  baseUrl,
  featureCode: scenario.featureCode,
  modelCode: scenario.modelCode,
  checks: [],
  task: null,
};

function saveReport() {
  mkdirSync(outputDir, { recursive: true });
  report.finishedAt = new Date().toISOString();
  writeFileSync(join(outputDir, `${runId}.json`), JSON.stringify(report, null, 2));
  writeFileSync(join(outputDir, 'latest.json'), JSON.stringify(report, null, 2));
  writeFileSync(join(outputDir, `latest-${selectedCase}.json`), JSON.stringify(report, null, 2));
  if (execute) {
    writeFileSync(
      join(outputDir, `latest-executed-${selectedCase}.json`),
      JSON.stringify(report, null, 2),
    );
  }
}

function record(name, ok, detail = {}) {
  report.checks.push({ name, ok, ...detail });
  console.log(`[${ok ? 'PASS' : 'FAIL'}] ${name}${detail.message ? ` — ${detail.message}` : ''}`);
}

async function request(path, init = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', ...(init.headers || {}) },
    signal: AbortSignal.timeout(60_000),
  });
  const body = await response.json().catch(() => ({}));
  return { response, body };
}

async function api(path, { method = 'GET', token, body, headers } = {}) {
  return request(path, {
    method,
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(headers || {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function requireOk(name, result, expectedStatus = 200) {
  const ok = result.response.status === expectedStatus && result.body?.code === 'OK';
  record(name, ok, {
    status: result.response.status,
    code: result.body?.code,
    message: ok ? undefined : result.body?.message || `HTTP ${result.response.status}`,
  });
  if (!ok) throw new Error(`${name} failed`);
  return result.body.data;
}

function missingFixtureNames() {
  return (scenario.required || []).filter((name) => {
    if (name.endsWith('_IDS')) return idsFromEnv(name).length === 0;
    return !process.env[name]?.trim();
  });
}

async function pollTask(token, taskId) {
  const startedAt = Date.now();
  const states = [];
  let transientErrors = 0;
  while (Date.now() - startedAt < timeoutMs) {
    let result;
    try {
      result = await api(`/v1/tasks/${taskId}`, { token });
    } catch (error) {
      transientErrors += 1;
      console.warn(
        `       transient poll error ${transientErrors}: ${error instanceof Error ? error.message : String(error)}`,
      );
      await new Promise((resolvePromise) => setTimeout(resolvePromise, 2000));
      continue;
    }
    if (result.response.status !== 200 || result.body?.code !== 'OK') {
      record('poll task', false, {
        status: result.response.status,
        code: result.body?.code,
        message: result.body?.message || `HTTP ${result.response.status}`,
      });
      throw new Error('poll task failed');
    }
    const task = result.body.data;
    const last = states.at(-1);
    if (!last || last.status !== task.status || last.progress !== task.progress) {
      states.push({ status: task.status, progress: task.progress, at: new Date().toISOString() });
      console.log(`       status=${task.status} progress=${task.progress}`);
    }
    if (['succeeded', 'failed', 'cancelled'].includes(task.status)) {
      return { task, states, transientErrors, elapsedMs: Date.now() - startedAt };
    }
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 2000));
  }
  throw new Error(`Task ${taskId} did not finish within ${timeoutMs}ms`);
}

async function main() {
  console.log(`ShopAgent core workflow E2E\ncase=${selectedCase} execute=${execute}\n`);

  const health = await request('/health');
  const healthOk = health.response.ok && health.body?.status === 'ok';
  record('API liveness', healthOk, { status: health.response.status });
  if (!healthOk) throw new Error('API liveness failed');

  const readiness = await request('/health/ready');
  const readinessOk = readiness.response.ok && readiness.body?.ok === true;
  record('API readiness', readinessOk, { status: readiness.response.status, checks: readiness.body?.checks });
  if (!readinessOk) throw new Error('API readiness failed');

  const login = await api('/v1/auth/login', {
    method: 'POST',
    body: { email, password },
  });
  const loginData = requireOk('login', login);
  const token = loginData?.tokens?.accessToken;
  if (!token) throw new Error('Login returned no access token');

  const models = await api(`/v1/models?featureCode=${encodeURIComponent(scenario.featureCode)}`);
  const modelList = requireOk('model catalog', models);
  const selectedModel = Array.isArray(modelList)
    ? modelList.find((item) => item.modelId === scenario.modelCode && item.enabled)
    : null;
  record('selected model available', Boolean(selectedModel), {
    modelCode: scenario.modelCode,
    availableModels: Array.isArray(modelList) ? modelList.map((item) => item.modelId) : [],
  });
  if (!selectedModel) throw new Error(`Model ${scenario.modelCode} is not available for ${scenario.featureCode}`);

  const fixtures = missingFixtureNames();
  record('required fixtures', fixtures.length === 0, { missing: fixtures });
  if (fixtures.length > 0) throw new Error(`Missing fixtures: ${fixtures.join(', ')}`);

  const accountBeforeResult = await api('/v1/points/account', { token });
  const accountBefore = requireOk('points before', accountBeforeResult);
  report.pointsBefore = accountBefore;

  if (!execute) {
    console.log('\nPreflight passed. No billable task was created.');
    console.log('Set CORE_E2E_EXECUTE=true to execute this case.');
    report.status = 'preflight_passed';
    saveReport();
    return;
  }

  const quoteResult = await api('/v1/tasks/quote', {
    method: 'POST',
    token,
    body: {
      featureCode: scenario.featureCode,
      modelCode: scenario.modelCode,
      input: scenario.input,
    },
  });
  const quote = requireOk('quote', quoteResult);
  report.quote = { credits: quote.credits, expiresAt: quote.expiresAt };
  if (Number(accountBefore.available) < Number(quote.credits)) {
    throw new Error(`Insufficient points: available=${accountBefore.available}, required=${quote.credits}`);
  }

  const taskResult = await api('/v1/tasks', {
    method: 'POST',
    token,
    headers: {
      'x-request-id': `e2e-${runId}`,
      'x-idempotency-key': `e2e-${runId}`,
    },
    body: {
      featureCode: scenario.featureCode,
      modelCode: scenario.modelCode,
      quoteId: quote.quoteId,
      input: scenario.input,
    },
  });
  const created = requireOk('create task', taskResult, 201);
  report.task = { id: created.id, initialStatus: created.status };

  const accountFrozenResult = await api('/v1/points/account', { token });
  const accountFrozen = requireOk('points frozen', accountFrozenResult);
  report.pointsFrozen = accountFrozen;
  const freezeOk =
    Number(accountFrozen.available) === Number(accountBefore.available) - Number(quote.credits) &&
    Number(accountFrozen.frozen) === Number(accountBefore.frozen) + Number(quote.credits);
  record('freeze delta', freezeOk, { credits: quote.credits });
  if (!freezeOk) throw new Error('Points freeze delta mismatch');

  const terminal = await pollTask(token, created.id);
  report.task = { ...report.task, ...terminal };
  const succeeded = terminal.task.status === 'succeeded';
  record('task succeeded', succeeded, {
    status: terminal.task.status,
    error: terminal.task.error,
    elapsedMs: terminal.elapsedMs,
  });
  if (!succeeded) throw new Error(`Task ended with ${terminal.task.status}`);

  const hasAssets = Array.isArray(terminal.task.output?.assetIds) && terminal.task.output.assetIds.length > 0;
  record('task output assets', hasAssets, { assetCount: terminal.task.output?.assetIds?.length || 0 });
  if (!hasAssets) throw new Error('Task succeeded without output assets');

  const accountAfterResult = await api('/v1/points/account', { token });
  const accountAfter = requireOk('points after', accountAfterResult);
  report.pointsAfter = accountAfter;
  const settlementOk = Number(accountAfter.frozen) === Number(accountBefore.frozen);
  record('settlement released frozen points', settlementOk, {
    frozenBefore: accountBefore.frozen,
    frozenAfter: accountAfter.frozen,
  });
  if (!settlementOk) throw new Error('Frozen points were not settled');

  const isResourceTraining = ['avatar_create', 'voice_clone'].includes(selectedCase);
  if (isResourceTraining) {
    const kind = selectedCase === 'avatar_create' ? 'avatar' : 'voice';
    const assetsResult = await api(`/v1/assets?kind=${kind}&scope=mine`, { token });
    const assets = requireOk('trained asset library', assetsResult);
    const trainedId = terminal.task.output?.assetIds?.[0];
    const trained = assets?.items?.find((item) => item.id === trainedId);
    record('trained resource ready', trained?.status === 'ready', {
      assetId: trainedId,
      status: trained?.status,
    });
    if (trained?.status !== 'ready') {
      throw new Error('Trained resource is not ready in asset library');
    }
    report.resource = { id: trainedId, kind, status: trained.status };
  } else {
    const worksResult = await api('/v1/works?pageSize=100', { token });
    const works = requireOk('works list', worksResult);
    const work = works?.items?.find((item) => item.taskId === created.id);
    record('work created', Boolean(work), { workId: work?.id });
    if (!work) throw new Error('Succeeded task is missing from works');

    const workResult = await api(`/v1/works/${work.id}`, { token });
    const workDetail = requireOk('work detail', workResult);
    const previewOk = Boolean(workDetail?.previewUrl);
    record('work preview', previewOk);
    if (!previewOk) throw new Error('Work preview URL is missing');

    const expectsVideo = [
      'text_to_video',
      'image_to_video',
      'reference_video',
      'video_edit',
      'translate',
      'digital_human',
      'digital_human_text',
      'digital_human_audio',
      'viral_copy',
      'viral_create',
    ].includes(selectedCase);
    if (expectsVideo) {
      const mediaResponse = await fetch(workDetail.previewUrl, {
        headers: { range: 'bytes=0-1' },
        signal: AbortSignal.timeout(60_000),
      });
      const mediaType = mediaResponse.headers.get('content-type') || '';
      const isVideo = mediaResponse.ok && mediaType.toLowerCase().startsWith('video/');
      record('work preview is video', isVideo, {
        status: mediaResponse.status,
        contentType: mediaType,
      });
      if (!isVideo) throw new Error(`Work preview is not video: ${mediaType || 'unknown'}`);
    }

    report.work = { id: work.id, hasPreviewUrl: previewOk };
  }
  report.status = 'passed';
  saveReport();
  console.log(`\nCore workflow E2E passed. Report: ${join(outputDir, 'latest.json')}`);
}

main().catch((error) => {
  report.status = 'failed';
  report.error = error instanceof Error ? error.message : String(error);
  saveReport();
  console.error(`\n${report.error}`);
  process.exitCode = 1;
});
