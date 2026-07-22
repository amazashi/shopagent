import type { PrismaClient } from '@shopagent/database';
import { nextSnowflakeId } from '../id.util';
import {
  buildPublicObjectUrl,
  createOssClient,
  loadOssEnvConfig,
  type OssEnvConfig,
} from './oss.env';

export type IngestResultInput = {
  userId: bigint;
  taskId: bigint;
  featureCode: string;
  sourceUrl: string;
};

export type IngestResultOutput = {
  assetId: string;
  previewUrl: string;
};

function extensionForMime(mimeType: string): string {
  if (mimeType === 'image/jpeg') return 'jpg';
  if (mimeType === 'image/webp') return 'webp';
  if (mimeType === 'video/mp4') return 'mp4';
  return 'png';
}

function mediaTypeForFeature(featureCode: string, mimeType: string): string {
  if (mimeType.startsWith('video/')) return 'video';
  if (mimeType.startsWith('audio/')) return 'audio';
  if (featureCode.includes('video')) return 'video';
  return 'image';
}

function buildGeneratedObjectKey(
  featureCode: string,
  userId: bigint,
  taskId: bigint,
  assetPublicId: string,
  ext: string,
): string {
  return `generated/${featureCode}/${userId.toString()}/${taskId.toString()}/${assetPublicId}.${ext}`;
}

function resolvePreviewUrl(cfg: OssEnvConfig, client: ReturnType<typeof createOssClient>, objectKey: string) {
  if (cfg.publicRead) {
    return buildPublicObjectUrl(cfg.publicBaseUrl, objectKey);
  }
  return client.signatureUrl(objectKey, { expires: cfg.signedUrlTtlSeconds });
}

function positiveInteger(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

async function withRetry<T>(label: string, operation: () => Promise<T>): Promise<T> {
  const maxAttempts = Math.min(
    3,
    positiveInteger(process.env.OSS_INGEST_MAX_ATTEMPTS, 2),
  );
  const retryDelayMs = positiveInteger(process.env.OSS_INGEST_RETRY_DELAY_MS, 1_000);

  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (attempt >= maxAttempts) break;
      console.warn(
        `[storage] ${label} attempt ${attempt}/${maxAttempts} failed, retrying: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
    }
  }
  throw lastError;
}

async function downloadSourceBuffer(sourceUrl: string): Promise<{ buffer: Buffer; mimeType: string }> {
  if (sourceUrl.startsWith('data:')) {
    const match = sourceUrl.match(/^data:([^;]+);base64,(.+)$/);
    if (!match) {
      throw new Error('Invalid data URL for OSS ingest');
    }
    return {
      mimeType: match[1] || 'image/png',
      buffer: Buffer.from(match[2], 'base64'),
    };
  }

  return withRetry('provider output download', async () => {
    const timeoutMs = positiveInteger(
      process.env.OSS_INGEST_DOWNLOAD_TIMEOUT_MS ?? process.env.OSS_INGEST_TIMEOUT_MS,
      180_000,
    );
    const response = await fetch(sourceUrl, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) {
      throw new Error(`Failed to download provider output: HTTP ${response.status}`);
    }
    const buffer = Buffer.from(await response.arrayBuffer());
    const mimeType = (response.headers.get('content-type') ?? 'image/png').split(';')[0].trim();
    return { buffer, mimeType };
  });
}

export async function ingestProviderOutput(
  prisma: PrismaClient,
  input: IngestResultInput,
): Promise<IngestResultOutput | null> {
  if (process.env.STORAGE_PROVIDER !== 'oss') {
    return null;
  }
  const cfg = loadOssEnvConfig();
  if (!cfg) {
    throw new Error('OSS storage is enabled but credentials are incomplete');
  }

  const { buffer, mimeType } = await downloadSourceBuffer(input.sourceUrl);
  const ext = extensionForMime(mimeType);
  const assetId = nextSnowflakeId();
  const assetPublicId = `asset_${assetId.toString()}`;
  const objectKey = buildGeneratedObjectKey(
    input.featureCode,
    input.userId,
    input.taskId,
    assetPublicId,
    ext,
  );

  const client = createOssClient(cfg);
  const uploadTimeoutMs = positiveInteger(
    process.env.OSS_INGEST_UPLOAD_TIMEOUT_MS,
    cfg.requestTimeoutMs,
  );
  await withRetry('OSS upload', () => client.put(objectKey, buffer, {
    timeout: uploadTimeoutMs,
    headers: { 'Content-Type': mimeType },
  }));

  const previewUrl = resolvePreviewUrl(cfg, client, objectKey);

  try {
    await prisma.mediaAsset.create({
      data: {
        id: assetId,
        userId: input.userId,
        storageProvider: 'oss',
        bucket: cfg.bucket,
        objectKey,
        url: previewUrl,
        mediaType: mediaTypeForFeature(input.featureCode, mimeType),
        mimeType,
        fileSize: BigInt(buffer.length),
        sourceType: 'ai_generated',
        status: 'ready',
        createdAt: new Date(),
      },
    });
  } catch (error) {
    try {
      await client.delete(objectKey);
    } catch (cleanupError) {
      console.warn(
        `[storage] failed to clean up OSS object after database error: ${
          cleanupError instanceof Error ? cleanupError.message : String(cleanupError)
        }`,
      );
    }
    throw error;
  }

  return { assetId: assetPublicId, previewUrl };
}

/**
 * Persist to OSS when enabled. Provider URLs are retained only when durable storage is disabled.
 */
export async function ingestOrKeepUrl(
  prisma: PrismaClient,
  input: IngestResultInput,
): Promise<IngestResultOutput> {
  const ingested = await ingestProviderOutput(prisma, input);
  if (ingested) return ingested;
  return {
    assetId: `asset_result_${input.taskId.toString()}_${nextSnowflakeId().toString().slice(-8)}`,
    previewUrl: input.sourceUrl,
  };
}

/**
 * Upload a local file (e.g. FFmpeg concat mp4) to OSS when configured;
 * otherwise expose as file:// URL for local dev.
 */
export async function ingestLocalFile(
  prisma: PrismaClient,
  input: {
    userId: bigint;
    taskId: bigint;
    featureCode: string;
    filePath: string;
    mimeType?: string;
  },
): Promise<IngestResultOutput> {
  const fs = await import('node:fs/promises');
  const pathMod = await import('node:path');
  const buffer = await fs.readFile(input.filePath);
  const ext = pathMod.extname(input.filePath).replace('.', '') || 'mp4';
  const mimeType =
    input.mimeType ||
    (ext === 'mp4' ? 'video/mp4' : ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : 'application/octet-stream');

  if (process.env.STORAGE_PROVIDER === 'oss') {
    const cfg = loadOssEnvConfig();
    if (!cfg) {
      throw new Error('OSS storage is enabled but credentials are incomplete');
    }
    const assetId = nextSnowflakeId();
    const assetPublicId = `asset_${assetId.toString()}`;
    const objectKey = buildGeneratedObjectKey(
      input.featureCode,
      input.userId,
      input.taskId,
      assetPublicId,
      ext === 'jpeg' ? 'jpg' : ext,
    );
    const client = createOssClient(cfg);
    await withRetry('OSS local-file upload', () => client.put(objectKey, buffer, {
      timeout: positiveInteger(process.env.OSS_INGEST_UPLOAD_TIMEOUT_MS, cfg.requestTimeoutMs),
      headers: { 'Content-Type': mimeType },
    }));
    const previewUrl = resolvePreviewUrl(cfg, client, objectKey);
    await prisma.mediaAsset.create({
      data: {
        id: assetId,
        userId: input.userId,
        storageProvider: 'oss',
        bucket: cfg.bucket,
        objectKey,
        url: previewUrl,
        mediaType: mediaTypeForFeature(input.featureCode, mimeType),
        mimeType,
        fileSize: BigInt(buffer.length),
        sourceType: 'ai_generated',
        status: 'ready',
        createdAt: new Date(),
      },
    });
    return { assetId: assetPublicId, previewUrl };
  }

  // Local fallback: keep path as file URL (not publicly fetchable, but task output retains it)
  const abs = pathMod.resolve(input.filePath);
  return {
    assetId: `asset_local_${input.taskId.toString()}_${nextSnowflakeId().toString().slice(-8)}`,
    previewUrl: `file://${abs.replace(/\\/g, '/')}`,
  };
}
