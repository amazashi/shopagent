#!/usr/bin/env node
/**
 * Direct image API smoke — no MySQL/Kafka required.
 * Reads APILIO_* / OPENAI_HK_* / IMAGE_API_* from apps/api/.env
 */
import { config as loadEnv } from 'dotenv';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const candidates = [
  resolve('apps/api/.env'),
];

for (const file of candidates) {
  if (existsSync(file)) {
    loadEnv({ path: file });
    break;
  }
}

const apilioKey = process.env.APILIO_API_KEY?.trim();
const hkKey = process.env.OPENAI_HK_API_KEY?.trim();
const genericKey = process.env.IMAGE_API_KEY?.trim() ?? process.env.OPENAI_API_KEY?.trim();

let baseUrl = '';
let apiKey = '';
let model = 'gpt-image-2';
let channel = '';

if (apilioKey) {
  apiKey = apilioKey;
  baseUrl = (process.env.APILIO_BASE_URL ?? 'https://api.apilio.ai/v1').replace(/\/$/, '');
  model = process.env.APILIO_IMAGE_MODEL ?? model;
  channel = 'apilio';
} else if (hkKey) {
  apiKey = hkKey;
  baseUrl = (process.env.OPENAI_HK_BASE_URL ?? 'https://api.openai-hk.com/v1').replace(/\/$/, '');
  model = process.env.OPENAI_HK_IMAGE_MODEL ?? model;
  channel = 'openai_hk';
} else if (genericKey) {
  apiKey = genericKey;
  baseUrl = (process.env.IMAGE_API_BASE_URL ?? process.env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1').replace(
    /\/$/,
    '',
  );
  model = process.env.IMAGE_API_MODEL ?? process.env.OPENAI_IMAGE_MODEL ?? model;
  channel = 'generic';
}

async function main() {
  console.log('Image provider direct smoke\n');

  if (!apiKey) {
    console.error('No image API key found. Set APILIO_API_KEY in apps/api/.env');
    process.exitCode = 1;
    return;
  }

  console.log(`channel=${channel} model=${model} base=${baseUrl}`);

  const res = await fetch(`${baseUrl}/images/generations`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      prompt: 'a simple red apple product photo on white background',
      size: '1024x1024',
      n: 1,
    }),
    signal: AbortSignal.timeout(Number(process.env.IMAGE_API_TIMEOUT_MS ?? 120_000)),
  });

  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error('failed', res.status, json);
    process.exitCode = 1;
    return;
  }

  const url = json.data?.[0]?.url ?? (json.data?.[0]?.b64_json ? '(b64)' : null);
  console.log('ok ->', url?.slice?.(0, 120) ?? url);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
