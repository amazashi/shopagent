#!/usr/bin/env node
/**
 * Infra smoke test (TASK-001)
 * Requires: infrastructure + API running on PORT (default 5321)
 */
const port = process.env.PORT ?? '5321';
const base = `http://127.0.0.1:${port}`;

async function fetchJson(path) {
  const res = await fetch(`${base}${path}`);
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

async function main() {
  console.log('ShopAgent infra smoke test\n');

  const live = await fetchJson('/health');
  console.log(`GET /health -> ${live.status}`, live.body);
  if (live.status !== 200) {
    process.exitCode = 1;
    return;
  }

  const ready = await fetchJson('/health/ready');
  console.log(`GET /health/ready -> ${ready.status}`, JSON.stringify(ready.body, null, 2));
  if (ready.status !== 200) {
    console.error('\nReady check failed. Is Docker infra running?  npm run infra:up');
    process.exitCode = 1;
    return;
  }

  console.log('\nAll checks passed.');
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
