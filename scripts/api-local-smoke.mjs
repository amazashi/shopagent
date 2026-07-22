#!/usr/bin/env node

/**
 * Minimal local API verification.
 *
 * Node's fetch does not inherit the Windows system proxy, so this verifies the
 * process actually listening on the configured loopback URL.
 */
const baseUrl = (process.env.API_SMOKE_BASE_URL || 'http://127.0.0.1:5321').replace(/\/$/, '');
const email = process.env.API_SMOKE_EMAIL || 'demo@shopagent.test';
const password = process.env.API_SMOKE_PASSWORD || '123456';

async function request(path, init) {
  const response = await fetch(`${baseUrl}${path}`, {
    ...init,
    signal: AbortSignal.timeout(30_000),
  });
  const body = await response.json().catch(() => ({}));
  return { response, body };
}

function pass(name, detail = '') {
  console.log(`[PASS] ${name}${detail ? ` — ${detail}` : ''}`);
}

function fail(name, detail) {
  throw new Error(`[FAIL] ${name} — ${detail}`);
}

async function main() {
  console.log(`ShopAgent local API smoke: ${baseUrl}\n`);

  const health = await request('/health');
  if (!health.response.ok || health.body?.status !== 'ok') {
    fail('liveness', `HTTP ${health.response.status}`);
  }
  pass('liveness', health.body.service || 'ok');

  const ready = await request('/health/ready');
  if (!ready.response.ok || ready.body?.ok !== true) {
    fail('readiness', `HTTP ${ready.response.status} ${JSON.stringify(ready.body)}`);
  }
  const checks = Object.entries(ready.body.checks || {})
    .map(([name, status]) => `${name}=${status?.ok ? 'ok' : 'failed'}`)
    .join(', ');
  pass('readiness', checks);

  const login = await request('/v1/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const hasToken = Boolean(login.body?.data?.tokens?.accessToken);
  if (!login.response.ok || !hasToken) {
    fail('demo login', `HTTP ${login.response.status} code=${login.body?.code || 'unknown'}`);
  }
  pass('demo login', login.body?.data?.user?.email || email);

  console.log('\nLocal API smoke passed.');
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
