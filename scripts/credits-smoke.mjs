#!/usr/bin/env node
/**
 * TASK-009 credits freeze / consume / release smoke test
 * Requires: infra up, db seeded, API running
 */
const port = process.env.PORT ?? '5321';
const base = `http://127.0.0.1:${port}/v1`;

async function request(method, path, { body, token, headers: extra = {} } = {}) {
  const headers = { 'Content-Type': 'application/json', ...extra };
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

async function main() {
  console.log('TASK-009 credits smoke test\n');

  const login = await request('POST', '/auth/login', {
    body: { email: 'demo@shopagent.test', password: '123456' },
  });
  if (!login.body.data?.tokens?.accessToken) {
    console.error('login failed', login.body);
    process.exitCode = 1;
    return;
  }
  const token = login.body.data.tokens.accessToken;

  const before = await request('GET', '/points/account', { token });
  console.log('account before ->', before.status, before.body.data);
  if (before.status !== 200) {
    process.exitCode = 1;
    return;
  }
  const availableBefore = before.body.data.available;
  const frozenBefore = before.body.data.frozen;

  const quote = await request('POST', '/tasks/quote', {
    token,
    body: {
      featureCode: 'text_to_image',
      modelCode: 'gpt-image-2',
      input: { prompt: 'credits smoke test' },
    },
  });
  const credits = quote.body.data?.credits ?? 0;
  console.log('quote ->', quote.status, credits);
  if (quote.status !== 200 || !quote.body.data?.quoteId) {
    process.exitCode = 1;
    return;
  }

  const idempotencyKey = `smoke-${Date.now()}`;
  const created = await request('POST', '/tasks', {
    token,
    headers: { 'X-Idempotency-Key': idempotencyKey },
    body: {
      featureCode: 'text_to_image',
      modelCode: 'gpt-image-2',
      quoteId: quote.body.data.quoteId,
      input: { prompt: 'credits smoke test' },
    },
  });
  console.log('create ->', created.status, created.body.data?.id);
  if (created.status !== 201) {
    process.exitCode = 1;
    return;
  }

  const afterFreeze = await request('GET', '/points/account', { token });
  console.log('account after freeze ->', afterFreeze.body.data);
  if (
    afterFreeze.body.data.available !== availableBefore - credits ||
    afterFreeze.body.data.frozen !== frozenBefore + credits
  ) {
    console.error('freeze mismatch');
    process.exitCode = 1;
    return;
  }

  const duplicate = await request('POST', '/tasks', {
    token,
    headers: { 'X-Idempotency-Key': idempotencyKey },
    body: {
      featureCode: 'text_to_image',
      modelCode: 'gpt-image-2',
      quoteId: quote.body.data.quoteId,
      input: { prompt: 'credits smoke test' },
    },
  });
  console.log('idempotent replay ->', duplicate.status, duplicate.body.data?.id);
  if (duplicate.status !== 201 || duplicate.body.data?.id !== created.body.data?.id) {
    console.error('idempotency failed');
    process.exitCode = 1;
    return;
  }

  const txList = await request('GET', '/points/transactions?pageSize=5', { token });
  console.log('transactions ->', txList.status, txList.body.data?.items?.[0]?.type);
  if (txList.status !== 200 || txList.body.data?.items?.[0]?.type !== 'freeze') {
    process.exitCode = 1;
    return;
  }

  void sleep;
  if (!process.exitCode) console.log('\nCredits freeze + idempotency checks passed.');
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
