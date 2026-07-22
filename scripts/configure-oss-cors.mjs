#!/usr/bin/env node

import OSS from 'ali-oss';
import { config as loadEnv } from 'dotenv';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const envFile = resolve('apps/api/.env');
if (existsSync(envFile)) loadEnv({ path: envFile, quiet: true });

const required = [
  'OSS_REGION',
  'OSS_ENDPOINT',
  'OSS_BUCKET',
  'OSS_ACCESS_KEY_ID',
  'OSS_ACCESS_KEY_SECRET',
];
const missing = required.filter((name) => !process.env[name]);
if (missing.length > 0) {
  throw new Error(`Missing OSS configuration: ${missing.join(', ')}`);
}

const allowedOrigins = (
  process.env.OSS_CORS_ALLOWED_ORIGINS ??
  'http://127.0.0.1:5323,http://localhost:5323,http://127.0.0.1:5326,http://localhost:5326'
)
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

const client = new OSS({
  region: process.env.OSS_REGION,
  endpoint: process.env.OSS_ENDPOINT,
  bucket: process.env.OSS_BUCKET,
  accessKeyId: process.env.OSS_ACCESS_KEY_ID,
  accessKeySecret: process.env.OSS_ACCESS_KEY_SECRET,
  secure: true,
});

let existingRules = [];
try {
  existingRules = (await client.getBucketCORS(process.env.OSS_BUCKET)).rules;
} catch (error) {
  if (error?.code !== 'NoSuchCORSConfiguration') throw error;
}

const toArray = (value) => (Array.isArray(value) ? value : value ? [value] : []);
const alreadyConfigured = existingRules.some((rule) => {
  const origins = toArray(rule.allowedOrigin);
  const methods = toArray(rule.allowedMethod);
  const headers = toArray(rule.allowedHeader);
  return (
    allowedOrigins.every((origin) => origins.includes(origin) || origins.includes('*')) &&
    ['GET', 'PUT', 'HEAD'].every((method) => methods.includes(method)) &&
    headers.includes('*')
  );
});

if (!alreadyConfigured) {
  await client.putBucketCORS(process.env.OSS_BUCKET, [
    ...existingRules,
    {
      allowedOrigin: allowedOrigins,
      allowedMethod: ['GET', 'PUT', 'HEAD'],
      allowedHeader: '*',
      exposeHeader: ['ETag', 'x-oss-request-id'],
      maxAgeSeconds: 600,
    },
  ]);
}

console.log(
  `${alreadyConfigured ? 'OSS CORS already configured' : 'OSS CORS configured'} for: ${allowedOrigins.join(', ')}`,
);
