#!/usr/bin/env node

const major = Number(process.versions.node.split('.')[0]);
const supported = major === 22;
const message = `ShopAgent requires Node 22 LTS; current=${process.version}`;

if (supported) {
  console.log(`[PASS] ${message}`);
} else if (process.env.NODE_VERSION_STRICT === 'true') {
  console.error(`[FAIL] ${message}`);
  process.exitCode = 1;
} else {
  console.warn(`[WARN] ${message}`);
  console.warn('Use nvm use, fnm use, Volta, or npm run dev:worker:node22.');
}
