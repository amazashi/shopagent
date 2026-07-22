#!/usr/bin/env node
/**
 * TASK-011 works smoke test (uses tasks pipeline to create a work)
 */
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';

const port = process.env.PORT ?? '5321';
const base = `http://127.0.0.1:${port}/v1`;

async function request(method, path, { body, token } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${base}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, body: json };
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function startWorker() {
  return spawn(process.execPath, [resolve('apps/worker/dist/main.js')], {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: process.env,
  });
}

async function main() {
  console.log('TASK-011 works smoke test\n');

  const worker = startWorker();
  await sleep(3000);

  const login = await request('POST', '/auth/login', {
    body: { email: 'demo@shopagent.test', password: '123456' },
  });
  const token = login.body.data?.tokens?.accessToken;
  if (!token) {
    process.exitCode = 1;
    worker.kill();
    return;
  }

  const quote = await request('POST', '/tasks/quote', {
    token,
    body: {
      featureCode: 'text_to_image',
      modelCode: 'gpt-image-2',
      input: { prompt: 'works smoke' },
    },
  });
  const created = await request('POST', '/tasks', {
    token,
    body: {
      featureCode: 'text_to_image',
      modelCode: 'gpt-image-2',
      quoteId: quote.body.data.quoteId,
      input: { prompt: 'works smoke' },
    },
  });
  const taskId = created.body.data?.id;
  if (!taskId) {
    process.exitCode = 1;
    worker.kill();
    return;
  }

  let succeeded = false;
  for (let i = 0; i < 30; i += 1) {
    const task = await request('GET', `/tasks/${taskId}`, { token });
    if (task.body.data?.status === 'succeeded') {
      succeeded = true;
      break;
    }
    await sleep(1000);
  }
  if (!succeeded) {
    console.error('task did not succeed');
    process.exitCode = 1;
    worker.kill();
    return;
  }

  const list = await request('GET', '/works?pageSize=10', { token });
  console.log('works list ->', list.status, list.body.data?.total, list.body.data?.items?.length);
  const work = list.body.data?.items?.find((item) => item.taskId === taskId);
  if (list.status !== 200 || !work) {
    process.exitCode = 1;
    worker.kill();
    return;
  }

  const detail = await request('GET', `/works/${work.id}`, { token });
  console.log('work detail ->', detail.status, detail.body.data?.previewUrl?.slice(0, 40));
  if (detail.status !== 200 || !detail.body.data?.previewUrl) {
    process.exitCode = 1;
  }

  worker.kill();
  if (!process.exitCode) console.log('\nWorks checks passed.');
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
