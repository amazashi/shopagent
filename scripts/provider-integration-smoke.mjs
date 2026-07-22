#!/usr/bin/env node
/**
 * Worker provider integration smoke — tests OpenAiImageProvider without Kafka/MySQL.
 */
import { config as loadEnv } from 'dotenv';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { OpenAiImageProvider } from '../apps/worker/dist/provider/openai-image.provider.js';

for (const file of [resolve('apps/api/.env')]) {
  if (existsSync(file)) {
    loadEnv({ path: file });
    break;
  }
}

async function main() {
  console.log('Provider integration smoke (worker adapter)\n');

  const provider = new OpenAiImageProvider();
  if (!provider.isConfigured()) {
    console.error('No image API keys configured');
    process.exitCode = 1;
    return;
  }

  console.log('primary channel:', provider.channel());

  const submit = await provider.submit({
    taskId: 999001n,
    featureCode: 'text_to_image',
    modelCode: 'gpt-image-2',
    provider: 'openai',
    providerModelCode: 'gpt-image-2',
    input: { prompt: 'a minimalist wristwatch product photo on white background' },
  });

  console.log('submit ->', submit.providerTaskId);
  const result = await provider.poll(submit.providerTaskId);
  console.log('poll ->', result.status, result.errorCode, result.errorMessage);
  console.log('url ->', result.outputs?.[0]?.url?.slice(0, 120));

  if (result.status !== 'succeeded' || !result.outputs?.[0]?.url) {
    process.exitCode = 1;
  } else {
    console.log('\nWorker provider integration passed.');
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
