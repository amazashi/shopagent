#!/usr/bin/env node
/**
 * TASK-011 affiliate smoke test
 * Requires: infra up, db seeded, API running
 */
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

async function login(email) {
  const res = await request('POST', '/auth/login', {
    body: { email, password: '123456' },
  });
  return res.body.data?.tokens?.accessToken ?? null;
}

async function main() {
  console.log('TASK-011 affiliate smoke test\n');

  const demoToken = await login('demo@shopagent.test');
  const basicToken = await login('basic@shopagent.test');
  if (!demoToken || !basicToken) {
    console.error('login failed');
    process.exitCode = 1;
    return;
  }

  const demoSummary = await request('GET', '/affiliate/summary', { token: demoToken });
  console.log('demo summary ->', demoSummary.status, demoSummary.body.data);
  if (
    demoSummary.status !== 200 ||
    !demoSummary.body.data?.enabled ||
    demoSummary.body.data.commissionHkd <= 0
  ) {
    process.exitCode = 1;
    return;
  }

  const shareCode = await request('POST', '/affiliate/share-code', { token: demoToken });
  console.log('demo share-code ->', shareCode.status, shareCode.body.data?.shareCode);
  if (shareCode.status !== 200 || !shareCode.body.data?.shareCode) {
    process.exitCode = 1;
    return;
  }

  const basicSummary = await request('GET', '/affiliate/summary', { token: basicToken });
  console.log('basic summary ->', basicSummary.status, basicSummary.body.data);
  if (basicSummary.status !== 200 || basicSummary.body.data?.enabled !== false) {
    process.exitCode = 1;
    return;
  }

  const basicShare = await request('POST', '/affiliate/share-code', { token: basicToken });
  console.log('basic share-code ->', basicShare.status, basicShare.body?.code ?? basicShare.body?.message);
  if (basicShare.status !== 403) {
    process.exitCode = 1;
    return;
  }

  if (!process.exitCode) console.log('\nAffiliate checks passed.');
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
