#!/usr/bin/env node

/**
 * Verifies that the running Vite development server is using the real API
 * proxy instead of MSW for representative public and authenticated routes.
 */
const baseUrl = (process.env.WEB_SMOKE_BASE_URL || 'http://127.0.0.1:5323').replace(/\/$/, '');
const email = process.env.API_SMOKE_EMAIL || 'demo@shopagent.test';
const password = process.env.API_SMOKE_PASSWORD || '123456';

async function request(path, init) {
  const startedAt = Date.now();
  const response = await fetch(`${baseUrl}${path}`, {
    ...init,
    signal: AbortSignal.timeout(30_000),
  });
  const body = await response.json().catch(() => ({}));
  return { response, body, latencyMs: Date.now() - startedAt };
}

function assertOk(name, result) {
  if (!result.response.ok || result.body?.code !== 'OK') {
    throw new Error(
      `[FAIL] ${name} — HTTP ${result.response.status} code=${result.body?.code || 'unknown'}`,
    );
  }
  console.log(`[PASS] ${name} — ${result.latencyMs}ms`);
}

async function main() {
  console.log(`ShopAgent web → real API smoke: ${baseUrl}\n`);

  const announcement = await request('/v1/content/announcement');
  assertOk('public announcement via Vite proxy', announcement);

  const models = await request('/v1/models?featureCode=text_to_image');
  assertOk('real model catalog via Vite proxy', models);
  if (!Array.isArray(models.body?.data) || models.body.data.length === 0) {
    throw new Error('[FAIL] real model catalog — empty model list');
  }

  const login = await request('/v1/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assertOk('demo login via Vite proxy', login);
  if (!login.body?.data?.tokens?.accessToken) {
    throw new Error('[FAIL] demo login — access token missing');
  }

  console.log('\nWeb real API smoke passed.');
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
