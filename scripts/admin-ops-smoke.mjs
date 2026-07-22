#!/usr/bin/env node
/**
 * Admin ops smoke — login, users, grant, tasks, models, invitations, stats
 * Requires: API running on PORT (default 5321), DB seeded
 */
const port = process.env.PORT ?? '5321';
const base = `http://127.0.0.1:${port}`;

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

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function main() {
  console.log('Admin ops smoke test\n');

  const login = await request('POST', '/admin/auth/login', {
    body: { email: 'admin@shopagent.local', password: '123456' },
  });
  console.log('login ->', login.status, login.body?.admin?.email);
  assert(login.status === 200 || login.status === 201, 'login failed');
  const token = login.body.accessToken;
  assert(token, 'missing accessToken');

  const users = await request('GET', '/admin/users?pageSize=10', { token });
  console.log('users ->', users.status, 'total=', users.body?.total);
  assert(users.status === 200 && users.body?.total >= 1, 'users list failed');

  const grant = await request('POST', '/admin/points/grant', {
    token,
    body: {
      email: 'demo@shopagent.test',
      points: 100,
      remark: 'admin-ops-smoke',
      idempotencyKey: `smoke-grant-${Date.now()}`,
    },
  });
  console.log('grant ->', grant.status, grant.body);
  assert(grant.status === 200 && grant.body?.available != null, 'grant failed');

  const replay = await request('POST', '/admin/points/grant', {
    token,
    body: {
      email: 'demo@shopagent.test',
      points: 100,
      remark: 'admin-ops-smoke',
      idempotencyKey: grant.body.idempotencyKey,
    },
  });
  console.log('grant replay ->', replay.status, 'replayed=', replay.body?.replayed);
  assert(replay.status === 200 && replay.body?.replayed === true, 'idempotent grant failed');

  const tasks = await request('GET', '/admin/tasks?pageSize=5', { token });
  console.log('tasks ->', tasks.status, 'total=', tasks.body?.total);
  assert(tasks.status === 200, 'tasks list failed');

  const models = await request('GET', '/admin/models', { token });
  console.log('models ->', models.status, 'items=', models.body?.items?.length);
  assert(models.status === 200 && models.body?.items?.length >= 1, 'models failed');

  const code = `SMOKE-${Date.now().toString(36).toUpperCase()}`;
  const invite = await request('POST', '/admin/invitation-codes', {
    token,
    body: { code, maxUses: 5, campaignName: 'ops-smoke' },
  });
  console.log('invite create ->', invite.status, invite.body?.code);
  assert(invite.status === 201 || invite.status === 200, 'invite create failed');

  const stats = await request('GET', '/admin/stats/summary', { token });
  console.log('stats ->', stats.status, stats.body);
  assert(stats.status === 200 && stats.body?.usersTotal >= 1, 'stats failed');

  const audit = await request('GET', '/admin/audit-logs?pageSize=5', { token });
  console.log('audit ->', audit.status, 'total=', audit.body?.total);
  assert(audit.status === 200, 'audit failed');

  const txs = await request('GET', '/admin/point-transactions?pageSize=5', { token });
  console.log('point-tx ->', txs.status, 'total=', txs.body?.total);
  assert(txs.status === 200, 'point transactions failed');

  console.log('\nAll admin ops checks passed.');
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
