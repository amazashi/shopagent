import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const require = createRequire(resolve(process.cwd(), 'apps/worker/package.json'));
const dotenv = require('dotenv');
dotenv.config({ path: resolve('apps/api/.env') });
process.env.VIRAL_COPY_DEMO_VIDEO_PATH = resolve(
  'test/a8e4b5c2daaa7426276efa251256ec3c.mp4',
);
console.log(
  'worker-env',
  'dashscope=',
  Boolean(process.env.DASHSCOPE_API_KEY),
  'kafka=',
  process.env.KAFKA_BROKERS,
  'demoVideo=',
  process.env.VIRAL_COPY_DEMO_VIDEO_PATH,
);
const child = spawn(process.execPath, [resolve('apps/worker/dist/main.js')], {
  stdio: 'inherit',
  env: process.env,
  cwd: process.cwd(),
});
child.on('exit', (code) => process.exit(code ?? 0));
