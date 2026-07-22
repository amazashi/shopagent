#!/usr/bin/env node
/**
 * TASK-007/010 tasks + outbox + worker smoke test
 * Requires: infra up, db seeded, API running (script spawns worker)
 */
import { config as loadEnv } from 'dotenv';
import { existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';

for (const file of [resolve('apps/api/.env')]) {
  if (existsSync(file)) {
    loadEnv({ path: file });
    break;
  }
}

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
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForInfra(attempts = 60) {
  const mysql = await import('mysql2/promise');
  const host = process.env.MYSQL_HOST ?? '127.0.0.1';
  const port = Number(process.env.MYSQL_PORT ?? 3307);
  const kafkaBrokers = (process.env.KAFKA_BROKERS ?? '127.0.0.1:9094').split(',');
  const [kafkaHost, kafkaPortRaw] = kafkaBrokers[0].split(':');
  const kafkaPort = Number(kafkaPortRaw ?? 9094);
  const net = await import('node:net');

  for (let i = 1; i <= attempts; i += 1) {
    let mysqlOk = false;
    let kafkaOk = false;
    try {
      const conn = await mysql.default.createConnection({
        host,
        port,
        user: process.env.MYSQL_USER ?? 'shopagent',
        password: process.env.MYSQL_PASSWORD ?? 'shopagent',
        database: process.env.MYSQL_DATABASE ?? 'shopagent',
        connectTimeout: 3000,
      });
      await conn.end();
      mysqlOk = true;
    } catch {
      // retry
    }

    try {
      await new Promise((resolve, reject) => {
        const socket = net.default.createConnection({ host: kafkaHost, port: kafkaPort }, () => {
          socket.end();
          resolve();
        });
        socket.setTimeout(3000);
        socket.on('timeout', () => {
          socket.destroy();
          reject(new Error('kafka timeout'));
        });
        socket.on('error', reject);
      });
      kafkaOk = true;
    } catch {
      // retry
    }

    if (mysqlOk && kafkaOk) {
      console.log(`infra ready (${host}:${port}, ${kafkaHost}:${kafkaPort})`);
      return;
    }
    console.log(`waiting for infra... attempt ${i}/${attempts} (mysql=${mysqlOk} kafka=${kafkaOk})`);
    await sleep(2000);
  }
  throw new Error('Infra not ready — start Docker and wait for healthy containers');
}

async function pollTask(token, taskId, targetStatus = 'succeeded', attempts = 120) {
  for (let i = 0; i < attempts; i += 1) {
    const res = await request('GET', `/tasks/${taskId}`, { token });
    if (res.status === 200 && res.body.data?.status === targetStatus) {
      return res.body.data;
    }
    await sleep(1000);
  }
  return null;
}

async function createTask(token, input, prompt = 'smoke test') {
  const quote = await request('POST', '/tasks/quote', {
    token,
    body: {
      featureCode: 'text_to_image',
      modelCode: 'gpt-image-2',
      input: { prompt, ...input },
    },
  });
  if (quote.status !== 200 || !quote.body.data?.quoteId) {
    throw new Error(`quote failed: ${quote.status}`);
  }

  const created = await request('POST', '/tasks', {
    token,
    body: {
      featureCode: 'text_to_image',
      modelCode: 'gpt-image-2',
      quoteId: quote.body.data.quoteId,
      input: { prompt, ...input },
    },
  });
  if (created.status !== 201) {
    throw new Error(`create failed: ${created.status}`);
  }
  return { task: created.body.data, credits: quote.body.data.credits };
}

function startWorker() {
  const workerMain = resolve('apps/worker/dist/main.js');
  return spawn(process.execPath, [workerMain], {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: process.env,
  });
}

async function main() {
  console.log('TASK-007/010 tasks smoke test\n');

  await waitForInfra();

  const worker = startWorker();
  worker.stdout?.on('data', (chunk) => process.stdout.write(`[worker] ${chunk}`));
  worker.stderr?.on('data', (chunk) => process.stderr.write(`[worker] ${chunk}`));
  await sleep(8000);

  const login = await request('POST', '/auth/login', {
    body: { email: 'demo@shopagent.test', password: '123456' },
  });
  if (!login.body.data?.tokens?.accessToken) {
    console.error('login failed', login.body);
    process.exitCode = 1;
    worker.kill();
    return;
  }
  const token = login.body.data.tokens.accessToken;

  const accountBefore = await request('GET', '/points/account', { token });
  const availableBefore = accountBefore.body.data?.available ?? 0;
  const frozenBefore = accountBefore.body.data?.frozen ?? 0;

  const { task: created, credits } = await createTask(token, {}, 'smoke success path');
  console.log(`create ->`, created.id, created.status);

  const afterFreeze = await request('GET', '/points/account', { token });
  if (
    afterFreeze.body.data?.available !== availableBefore - credits ||
    afterFreeze.body.data?.frozen !== frozenBefore + credits
  ) {
    console.error('freeze mismatch', afterFreeze.body.data);
    process.exitCode = 1;
    worker.kill();
    return;
  }

  const done = await pollTask(token, created.id);
  console.log(`poll ->`, done?.status, done?.output?.assetIds?.[0]);
  if (!done || done.status !== 'succeeded' || !done.output?.assetIds?.length) {
    process.exitCode = 1;
    worker.kill();
    return;
  }

  const afterConsume = await request('GET', '/points/account', { token });
  console.log('account after consume ->', afterConsume.body.data);
  if (
    afterConsume.body.data?.available !== availableBefore - credits ||
    afterConsume.body.data?.frozen !== frozenBefore
  ) {
    console.error('consume mismatch');
    process.exitCode = 1;
    worker.kill();
    return;
  }

  const list = await request('GET', '/tasks?pageSize=10', { token });
  console.log(`list -> ${list.status}`, list.body.data?.total, list.body.data?.items?.length);
  if (list.status !== 200 || !list.body.data?.items?.some((t) => t.id === created.id)) {
    console.error('list missing task');
    process.exitCode = 1;
    worker.kill();
    return;
  }

  const { task: cancelCandidate } = await createTask(token, {}, 'cancel test');
  const cancelled = await request('POST', `/tasks/${cancelCandidate.id}/cancel`, { token });
  console.log(`cancel -> ${cancelled.status}`, cancelled.body.data?.status);
  if (cancelled.status !== 200 || cancelled.body.data?.status !== 'cancelled') {
    process.exitCode = 1;
    worker.kill();
    return;
  }

  const { task: failCandidate } = await createTask(
    token,
    { __mockFail: true },
    'retry test fail',
  );
  const failed = await pollTask(token, failCandidate.id, 'failed');
  console.log(`fail poll ->`, failed?.status, failed?.error?.code);
  if (!failed || failed.status !== 'failed') {
    process.exitCode = 1;
    worker.kill();
    return;
  }

  const retried = await request('POST', `/tasks/${failCandidate.id}/retry`, { token });
  console.log(`retry -> ${retried.status}`, retried.body.data?.id, retried.body.data?.status);
  if (retried.status !== 200 || retried.body.data?.status !== 'queued') {
    process.exitCode = 1;
    worker.kill();
    return;
  }

  const retriedDone = await pollTask(token, retried.body.data.id);
  console.log(`retry poll ->`, retriedDone?.status);
  if (!retriedDone || retriedDone.status !== 'succeeded') {
    process.exitCode = 1;
  }

  worker.kill();
  if (!process.exitCode) console.log('\nAll task pipeline checks passed.');
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
