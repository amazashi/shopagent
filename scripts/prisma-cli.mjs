#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { config as loadEnv } from 'dotenv';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const envFile = process.env.SHOPAGENT_ENV_FILE?.trim()
  ? resolve(process.cwd(), process.env.SHOPAGENT_ENV_FILE)
  : resolve(root, 'apps/api/.env');

if (!existsSync(envFile)) {
  throw new Error(`Missing runtime configuration: ${envFile}`);
}

loadEnv({ path: envFile, override: false });
const require = createRequire(import.meta.url);
const prismaCli = require.resolve('prisma/build/index.js', {
  paths: [resolve(root, 'packages/database')],
});
const child = spawn(process.execPath, [prismaCli, ...process.argv.slice(2)], {
  cwd: resolve(root, 'packages/database'),
  env: process.env,
  stdio: 'inherit',
});
child.on('exit', (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  process.exitCode = code ?? 1;
});
