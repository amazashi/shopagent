#!/usr/bin/env node
/**
 * Video provider smoke — DashScope / Volc Seedance / Apilio Veo.
 * Reads keys from apps/api/.env
 *
 * Usage:
 *   node scripts/provider-video-smoke.mjs
 *   VIDEO_SMOKE_MODEL=happyhorse-1.1-t2v node scripts/provider-video-smoke.mjs
 *   VIDEO_SMOKE_PROVIDER=volc VIDEO_SMOKE_MODEL=doubao-seedance-2-0-fast-260128 node scripts/provider-video-smoke.mjs
 *   VIDEO_SMOKE_PROVIDER=apilio VIDEO_SMOKE_MODEL=veo3.1-fast node scripts/provider-video-smoke.mjs
 *   VIDEO_SMOKE_POLL=false node scripts/provider-video-smoke.mjs   # submit only
 */
import { config as loadEnv } from 'dotenv';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const candidates = [
  resolve('apps/api/.env'),
];

for (const file of candidates) {
  if (existsSync(file)) {
    loadEnv({ path: file, override: false });
  }
}

const model = process.env.VIDEO_SMOKE_MODEL?.trim() || 'wan2.7-t2v';
const doPoll = process.env.VIDEO_SMOKE_POLL !== 'false';
const timeoutMs = Number(process.env.VIDEO_API_TIMEOUT_MS ?? 600_000);
const intervalMs = Number(process.env.VIDEO_API_POLL_INTERVAL_MS ?? 8_000);
const prompt =
  process.env.VIDEO_SMOKE_PROMPT?.trim() ||
  'a red product bottle on white table, slow camera push, commercial ad';

function inferProvider(modelCode) {
  const explicit = process.env.VIDEO_SMOKE_PROVIDER?.trim().toLowerCase();
  if (explicit) return explicit;
  const lower = modelCode.toLowerCase();
  if (lower.includes('seedance') || lower.includes('doubao-seedance')) return 'volc';
  if (lower.includes('veo')) return 'apilio';
  return 'dashscope';
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function extractVideoUrl(payload) {
  const text = JSON.stringify(payload);
  const m = text.match(/https:\/\/[^"\\]+\.mp4[^"\\]*/i);
  return m?.[0]?.replace(/\\u0026/g, '&');
}

async function smokeDashScope() {
  const apiKey =
    process.env.DASHSCOPE_API_KEY?.trim() ||
    process.env.ALIYUN_DASHSCOPE_API_KEY?.trim() ||
    '';
  const base = (process.env.DASHSCOPE_API_BASE ?? 'https://dashscope.aliyuncs.com').replace(
    /\/$/,
    '',
  );
  const inspection =
    process.env.DASHSCOPE_DISABLE_INSPECTION === 'true' ? 'disable' : 'enable';

  console.log('DashScope video smoke\n');
  if (!apiKey) {
    console.error('Set DASHSCOPE_API_KEY in apps/api/.env');
    process.exitCode = 1;
    return;
  }
  console.log(`model=${model} base=${base} poll=${doPoll}`);

  const body = model.startsWith('happyhorse')
    ? {
        model,
        input: { prompt },
        parameters: {
          resolution: '720P',
          ratio: '9:16',
          duration: 5,
          watermark: false,
        },
      }
    : {
        model,
        input: { prompt },
        parameters: {
          resolution: '720P',
          duration: 5,
          prompt_extend: true,
          watermark: false,
        },
      };

  const submitRes = await fetch(
    `${base}/api/v1/services/aigc/video-generation/video-synthesis`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'X-DashScope-Async': 'enable',
        'X-DashScope-DataInspection': inspection,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(60_000),
    },
  );
  const submitJson = await submitRes.json().catch(() => ({}));
  if (!submitRes.ok) {
    console.error('submit failed', submitRes.status, submitJson);
    process.exitCode = 1;
    return;
  }
  const taskId = submitJson?.output?.task_id || submitJson?.task_id;
  console.log('submitted task_id=', taskId);
  if (!taskId) {
    console.error('no task_id', submitJson);
    process.exitCode = 1;
    return;
  }
  if (!doPoll) {
    console.log('skip poll (VIDEO_SMOKE_POLL=false)');
    return;
  }

  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await sleep(intervalMs);
    const pollRes = await fetch(`${base}/api/v1/tasks/${encodeURIComponent(taskId)}`, {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'X-DashScope-DataInspection': inspection,
      },
      signal: AbortSignal.timeout(30_000),
    });
    const pollJson = await pollRes.json().catch(() => ({}));
    const status = String(pollJson?.output?.task_status || pollJson?.task_status || '').toUpperCase();
    console.log('poll status=', status || pollRes.status);
    if (status === 'SUCCEEDED' || status === 'SUCCESS') {
      const url = extractVideoUrl(pollJson);
      console.log('ok ->', url?.slice?.(0, 160) ?? pollJson);
      return;
    }
    if (status === 'FAILED' || status === 'CANCELED' || status === 'CANCELLED') {
      console.error('failed', pollJson);
      process.exitCode = 1;
      return;
    }
  }
  console.error('timeout waiting for task', taskId);
  process.exitCode = 1;
}

async function smokeVolc() {
  const apiKey =
    process.env.VOLCENGINE_API_KEY?.trim() ||
    process.env.ARK_API_KEY?.trim() ||
    process.env.VOLC_API_KEY?.trim() ||
    '';
  const base = (
    process.env.VOLCENGINE_BASE_URL?.trim() ||
    process.env.ARK_BASE_URL?.trim() ||
    'https://ark.cn-beijing.volces.com/api/v3'
  ).replace(/\/$/, '');

  console.log('Volc Seedance video smoke\n');
  if (!apiKey) {
    console.error('Set VOLCENGINE_API_KEY in apps/api/.env');
    process.exitCode = 1;
    return;
  }
  console.log(`model=${model} base=${base} poll=${doPoll}`);

  const body = {
    model,
    content: [{ type: 'text', text: prompt }],
  };

  const submitRes = await fetch(`${base}/contents/generations/tasks`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60_000),
  });
  const submitJson = await submitRes.json().catch(() => ({}));
  if (!submitRes.ok) {
    console.error('submit failed', submitRes.status, submitJson);
    process.exitCode = 1;
    return;
  }
  const taskId = submitJson?.id || submitJson?.task_id;
  console.log('submitted task_id=', taskId);
  if (!taskId) {
    console.error('no task_id', submitJson);
    process.exitCode = 1;
    return;
  }
  if (!doPoll) {
    console.log('skip poll (VIDEO_SMOKE_POLL=false)');
    return;
  }

  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await sleep(intervalMs);
    const pollRes = await fetch(
      `${base}/contents/generations/tasks/${encodeURIComponent(taskId)}`,
      {
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(30_000),
      },
    );
    const pollJson = await pollRes.json().catch(() => ({}));
    const status = String(pollJson?.status || pollJson?.task_status || '').toUpperCase();
    console.log('poll status=', status || pollRes.status);
    if (['SUCCEEDED', 'SUCCESS', 'COMPLETED', 'DONE'].includes(status)) {
      const url = extractVideoUrl(pollJson);
      console.log('ok ->', url?.slice?.(0, 160) ?? pollJson);
      return;
    }
    if (['FAILED', 'CANCELED', 'CANCELLED', 'ERROR'].includes(status)) {
      console.error('failed', pollJson);
      process.exitCode = 1;
      return;
    }
  }
  console.error('timeout waiting for task', taskId);
  process.exitCode = 1;
}

async function smokeApilio() {
  const apiKey = process.env.APILIO_API_KEY?.trim() || '';
  let base = (
    process.env.APILIO_VIDEO_BASE_URL?.trim() ||
    process.env.APILIO_BASE_URL?.trim() ||
    'https://api.apilio.ai/v1'
  ).replace(/\/$/, '');
  if (base.endsWith('/v1')) base = base.slice(0, -3).replace(/\/$/, '');

  console.log('Apilio Veo video smoke\n');
  if (!apiKey) {
    console.error('Set APILIO_API_KEY in apps/api/.env');
    process.exitCode = 1;
    return;
  }
  console.log(`model=${model} base=${base} poll=${doPoll}`);

  const body = {
    model,
    prompt,
    enhance_prompt: true,
  };

  const submitRes = await fetch(`${base}/v1/video/generations`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(90_000),
  });
  const submitJson = await submitRes.json().catch(() => ({}));
  if (!submitRes.ok) {
    console.error('submit failed', submitRes.status, submitJson);
    process.exitCode = 1;
    return;
  }
  const taskId = submitJson?.id || submitJson?.task_id;
  console.log('submitted id=', taskId);
  if (!taskId) {
    console.error('no id', submitJson);
    process.exitCode = 1;
    return;
  }
  if (!doPoll) {
    console.log('skip poll (VIDEO_SMOKE_POLL=false)');
    return;
  }

  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await sleep(Math.max(intervalMs, 10_000));
    const pollRes = await fetch(`${base}/v1/video/generations/${encodeURIComponent(taskId)}`, {
      // GET without Content-Type
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(30_000),
    });
    const pollJson = await pollRes.json().catch(() => ({}));
    const data =
      pollJson?.code === 'success' && pollJson?.data && typeof pollJson.data === 'object'
        ? pollJson.data
        : pollJson;
    const status = String(data?.status || pollJson?.status || '')
      .toLowerCase()
      .replace(/[_-]/g, '');
    console.log('poll status=', status || pollRes.status);
    if (['completed', 'succeeded', 'success', 'finished', 'done'].includes(status)) {
      const url = extractVideoUrl(pollJson);
      console.log('ok ->', url?.slice?.(0, 160) ?? pollJson);
      return;
    }
    if (['failed', 'error', 'cancelled', 'failure'].includes(status)) {
      console.error('failed', pollJson);
      process.exitCode = 1;
      return;
    }
  }
  console.error('timeout waiting for task', taskId);
  process.exitCode = 1;
}

async function main() {
  const provider = inferProvider(model);
  if (provider === 'volc' || provider === 'seedance' || provider === 'ark') {
    await smokeVolc();
    return;
  }
  if (provider === 'apilio' || provider === 'veo') {
    await smokeApilio();
    return;
  }
  await smokeDashScope();
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
