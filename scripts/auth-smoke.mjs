#!/usr/bin/env node
/**
 * User auth smoke test (TASK-004)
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

async function main() {
  console.log('TASK-004 user auth smoke test\n');

  const badLogin = await request('POST', '/auth/login', {
    body: { email: 'demo@shopagent.test', password: 'wrong' },
  });
  console.log(`login wrong password -> ${badLogin.status}`, badLogin.body.code);
  if (badLogin.status !== 400 || badLogin.body.code !== 'VALIDATION_ERROR') process.exitCode = 1;

  const badInvite = await request('POST', '/auth/register', {
    body: { email: `new_${Date.now()}@test.com`, password: '123456', invitationCode: 'INVALID' },
  });
  console.log(`register bad invite -> ${badInvite.status}`, badInvite.body.code);
  if (badInvite.status !== 400 || badInvite.body.code !== 'INVITATION_REQUIRED') process.exitCode = 1;

  const login = await request('POST', '/auth/login', {
    body: { email: 'demo@shopagent.test', password: '123456' },
  });
  console.log(`login demo -> ${login.status}`, login.body.data?.user?.email);
  if (login.status !== 200 || login.body.code !== 'OK') {
    process.exitCode = 1;
    return;
  }

  const access = login.body.data.tokens.accessToken;
  const refresh = login.body.data.tokens.refreshToken;

  const me = await request('GET', '/auth/me', { token: access });
  console.log(`me -> ${me.status}`, me.body.data?.shareProgramEnabled);
  if (me.status !== 200 || me.body.data?.email !== 'demo@shopagent.test') process.exitCode = 1;

  const refreshed = await request('POST', '/auth/refresh', {
    body: { refreshToken: refresh },
  });
  console.log(`refresh -> ${refreshed.status}`, refreshed.body.data?.accessToken ? 'ok' : refreshed.body);
  if (refreshed.status !== 200 || !refreshed.body.data?.accessToken) process.exitCode = 1;

  const dupEmail = `dup_${Date.now()}@test.com`;
  await request('POST', '/auth/register', {
    body: { email: dupEmail, password: '123456', invitationCode: 'SHOP-2026' },
  });
  const dup = await request('POST', '/auth/register', {
    body: { email: dupEmail, password: '123456', invitationCode: 'SHOP-2026' },
  });
  console.log(`register duplicate -> ${dup.status}`, dup.body.code);
  if (dup.status !== 409) process.exitCode = 1;

  const logout = await request('POST', '/auth/logout', { token: access });
  console.log(`logout -> ${logout.status}`, logout.body.code);
  if (logout.status !== 200) process.exitCode = 1;

  if (!process.exitCode) console.log('\nAll user auth checks passed.');
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
