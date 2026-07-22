#!/usr/bin/env node
import assert from 'node:assert/strict';

const baseUrl = `http://127.0.0.1:${process.env.PORT ?? '5321'}`;

const login = await fetch(`${baseUrl}/admin/auth/login`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: 'admin@shopagent.local', password: '123456' }),
  signal: AbortSignal.timeout(15_000),
});
const loginBody = await login.json();
assert.ok(login.ok && loginBody.accessToken, 'Admin login failed');

const response = await fetch(`${baseUrl}/admin/provider-metrics?hours=24`, {
  headers: { Authorization: `Bearer ${loginBody.accessToken}` },
  signal: AbortSignal.timeout(15_000),
});
const body = await response.json();
assert.equal(response.status, 200);
assert.equal(body.window.hours, 24);
assert.equal(typeof body.totals.calls, 'number');
assert.ok(Array.isArray(body.byProviderOperation));
assert.ok(Array.isArray(body.recentFailures));
assert.ok(['healthy', 'warning', 'critical'].includes(body.alerts.status));
assert.equal(typeof body.alerts.activeCount, 'number');
assert.ok(Array.isArray(body.alerts.alerts));
console.log('[PASS] Admin Provider metrics API');
