#!/usr/bin/env node
/**
 * Worker OSS result ingest smoke — downloads a public image and uploads to OSS.
 * Does not require API/MySQL.
 */
import { config as loadEnv } from 'dotenv';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient } from '@shopagent/database';
import { ingestProviderOutput } from '../apps/worker/dist/storage/result-ingest.js';

for (const file of [resolve('apps/api/.env')]) {
  if (existsSync(file)) {
    loadEnv({ path: file });
    break;
  }
}

async function main() {
  console.log('Worker OSS result ingest smoke\n');

  if (process.env.STORAGE_PROVIDER !== 'oss') {
    console.error('STORAGE_PROVIDER must be oss');
    process.exitCode = 1;
    return;
  }

  const prisma = new PrismaClient();
  try {
    await prisma.$connect();
    const result = await ingestProviderOutput(prisma, {
      userId: 1n,
      taskId: 999002n,
      featureCode: 'text_to_image',
      sourceUrl:
        'https://images.unsplash.com/photo-1612872087720-bb876e2e67d1?w=200&h=200&fit=crop',
    });

    if (!result) {
      console.error('ingest returned null — check OSS env');
      process.exitCode = 1;
      return;
    }

    console.log('ingest ->', result.assetId);
    console.log('preview ->', result.previewUrl.slice(0, 100));

    const asset = await prisma.mediaAsset.findFirst({
      where: { objectKey: { contains: '999002' } },
      orderBy: { createdAt: 'desc' },
    });
    console.log('db row ->', asset?.id?.toString(), asset?.sourceType, asset?.status);

    if (asset?.objectKey) {
      const { createOssClient, loadOssEnvConfig } = await import(
        '../apps/worker/dist/storage/oss.env.js'
      );
      const cfg = loadOssEnvConfig();
      if (cfg) {
        await createOssClient(cfg).delete(asset.objectKey);
        await prisma.mediaAsset.delete({ where: { id: asset.id } });
        console.log('cleanup -> ok');
      }
    }

    console.log('\nWorker OSS ingest smoke passed.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
