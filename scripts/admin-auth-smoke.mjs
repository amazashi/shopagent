#!/usr/bin/env node
/**
 * Admin auth smoke test (TASK-003)
 * Requires: infra up, db seeded, API running on PORT (default 5321)
 */
import { createHmac } from 'node:crypto';

const port = process.env.PORT ?? '5321';
const base = `http://127.0.0.1:${port}`;
const secret = process.env.ADMIN_JWT_SECRET ?? 'dev-admin-jwt-secret-change-me';

async function request(method, path, { body, token } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${base}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: res.status, body: json };
}

function base64url(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function signUserToken() {
  const header = base64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = base64url(
    JSON.stringify({
      sub: '1002',
      email: 'demo@shopagent.test',
      typ: 'user',
      role: 'user',
      exp: Math.floor(Date.now() / 1000) + 3600,
    }),
  );
  const data = `${header}.${payload}`;
  const sig = createHmac('sha256', secret)
    .update(data)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
  return `${data}.${sig}`;
}

async function main() {
  console.log('TASK-003 admin auth smoke test\n');

  const bad = await request('POST', '/admin/auth/login', {
    body: { email: 'admin@shopagent.local', password: 'wrong-password' },
  });
  console.log(`POST /admin/auth/login (wrong pwd) -> ${bad.status}`);
  if (bad.status !== 401) process.exitCode = 1;

  const login = await request('POST', '/admin/auth/login', {
    body: { email: 'admin@shopagent.local', password: '123456' },
  });
  console.log(`POST /admin/auth/login -> ${login.status}`, login.body?.admin?.email ?? login.body);
  if (login.status !== 201 && login.status !== 200) {
    process.exitCode = 1;
    return;
  }

  const token = login.body?.accessToken;
  const me = await request('GET', '/admin/me', { token });
  console.log(`GET /admin/me -> ${me.status}`, me.body);
  if (me.status !== 200) process.exitCode = 1;

  const userToken = signUserToken();
  const forbidden = await request('GET', '/admin/me', { token: userToken });
  console.log(`GET /admin/me (user token) -> ${forbidden.status}`);
  if (forbidden.status !== 403) process.exitCode = 1;

  const noAuth = await request('GET', '/admin/me');
  console.log(`GET /admin/me (no token) -> ${noAuth.status}`);
  if (noAuth.status !== 401) process.exitCode = 1;

  if (!process.exitCode) {
    console.log('\nAll admin auth checks passed.');
    console.log('Verify audit_logs: npm run db:verify-audit');
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
