#!/usr/bin/env node
/**
 * OSS storage smoke — presigned PUT upload + complete + delete.
 * Requires: API running, STORAGE_PROVIDER=oss, OSS credentials in apps/api/.env
 */
import { config as loadEnv } from 'dotenv';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

for (const file of [resolve('apps/api/.env')]) {
  if (existsSync(file)) {
    loadEnv({ path: file });
    break;
  }
}

const port = process.env.PORT ?? '5321';
const base = `http://127.0.0.1:${port}/v1`;

const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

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

async function main() {
  console.log('OSS storage smoke test\n');

  if (process.env.STORAGE_PROVIDER !== 'oss') {
    console.error('STORAGE_PROVIDER must be oss');
    process.exitCode = 1;
    return;
  }
  if (!process.env.OSS_ACCESS_KEY_ID || !process.env.OSS_ACCESS_KEY_SECRET) {
    console.error('Missing OSS_ACCESS_KEY_ID / OSS_ACCESS_KEY_SECRET in apps/api/.env');
    process.exitCode = 1;
    return;
  }

  const login = await request('POST', '/auth/login', {
    body: { email: 'demo@shopagent.test', password: '123456' },
  });
  if (!login.body.data?.tokens?.accessToken) {
    console.error('login failed', login.body);
    process.exitCode = 1;
    return;
  }
  const token = login.body.data.tokens.accessToken;
  console.log('login -> ok');

  const png = Buffer.from(PNG_BASE64, 'base64');
  const intent = await request('POST', '/assets/upload-url', {
    token,
    body: {
      fileName: 'oss-smoke.png',
      mimeType: 'image/png',
      size: png.length,
      purpose: 'reference',
    },
  });
  console.log('upload-url ->', intent.status, intent.body.data?.uploadUrl?.slice(0, 80));
  if (intent.status !== 200 || !intent.body.data?.uploadUrl?.startsWith('https://')) {
    console.error(intent.body);
    process.exitCode = 1;
    return;
  }

  const { assetId, uploadUrl, headers } = intent.body.data;
  const putRes = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': 'image/png',
      ...(headers ?? {}),
    },
    body: png,
  });
  console.log('oss PUT ->', putRes.status);
  if (!putRes.ok) {
    console.error(await putRes.text().catch(() => ''));
    process.exitCode = 1;
    return;
  }

  const complete = await request('POST', '/assets/complete', {
    token,
    body: { assetId },
  });
  console.log('complete ->', complete.status, complete.body.data?.previewUrl?.slice(0, 100));
  if (complete.status !== 200 || complete.body.data?.status !== 'ready') {
    console.error(complete.body);
    process.exitCode = 1;
    return;
  }

  const removed = await request('DELETE', `/assets/${assetId}`, { token });
  console.log('delete ->', removed.status, removed.body.code);
  if (removed.status !== 200) {
    process.exitCode = 1;
    return;
  }

  console.log('\nOSS storage smoke passed.');
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
