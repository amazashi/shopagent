import type { PrismaClient } from '@shopagent/database';
import {
  createOssClient,
  loadOssEnvConfig,
  type OssEnvConfig,
} from '../storage/oss.env';

export function parseAssetPublicId(publicId: string): bigint | null {
  const raw = publicId.startsWith('asset_') ? publicId.slice('asset_'.length) : publicId;
  if (!/^\d+$/.test(raw)) return null;
  try {
    return BigInt(raw);
  } catch {
    return null;
  }
}

export async function resolveMediaAccess(
  prisma: PrismaClient,
  userId: bigint,
  assetPublicId: string,
): Promise<{
  id: bigint;
  url: string | null;
  objectKey: string;
  bucket: string;
  storageProvider: string;
  mimeType: string | null;
  mediaType: string;
}> {
  const id = parseAssetPublicId(assetPublicId);
  if (!id) {
    throw new Error(`Invalid asset id: ${assetPublicId}`);
  }
  const row = await prisma.mediaAsset.findFirst({
    where: { id, userId, deletedAt: null },
  });
  if (!row) {
    throw new Error(`Asset not found: ${assetPublicId}`);
  }
  return {
    id: row.id,
    url: row.url,
    objectKey: row.objectKey,
    bucket: row.bucket,
    storageProvider: row.storageProvider,
    mimeType: row.mimeType,
    mediaType: row.mediaType,
  };
}

export async function resolveMediaBytes(
  prisma: PrismaClient,
  userId: bigint,
  assetPublicId: string,
): Promise<{ bytes: Buffer; mimeType: string; fileName: string }> {
  const asset = await resolveMediaAccess(prisma, userId, assetPublicId);
  const mimeType = asset.mimeType || 'application/octet-stream';
  const fileName = asset.objectKey.split('/').at(-1) || `${assetPublicId}.mp4`;

  if (asset.url?.startsWith('file://')) {
    const fs = await import('node:fs/promises');
    return {
      bytes: await fs.readFile(asset.url.replace(/^file:\/\//, '')),
      mimeType,
      fileName,
    };
  }

  const urls: string[] = [];
  if (asset.url && /^https?:\/\//i.test(asset.url)) urls.push(asset.url);
  if (asset.storageProvider === 'oss' && !asset.objectKey.startsWith('demo/')) {
    const cfg = loadOssEnvConfig();
    if (cfg) {
      const client = createOssClient(cfg);
      urls.push(
        client.signatureUrl(asset.objectKey, {
          expires: Number(process.env.OSS_SIGNED_URL_TTL_SECONDS ?? 3600),
          method: 'GET',
        }),
      );
    }
  }

  let lastError = 'no fetchable URL';
  for (const url of [...new Set(urls)]) {
    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(Number(process.env.MEDIA_FETCH_TIMEOUT_MS ?? 180_000)),
      });
      if (!response.ok) {
        lastError = `HTTP ${response.status}`;
        continue;
      }
      return {
        bytes: Buffer.from(await response.arrayBuffer()),
        mimeType: (response.headers.get('content-type') || mimeType).split(';')[0].trim(),
        fileName,
      };
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
  }

  throw new Error(`Cannot read media bytes for ${assetPublicId}: ${lastError}`);
}

/**
 * Produce a fresh http(s) URL that an external Provider can fetch.
 * Prefer a newly signed OSS URL over a possibly expired URL stored on the asset row.
 */
export async function resolveProviderMediaUrl(
  prisma: PrismaClient,
  userId: bigint,
  assetPublicId: string,
): Promise<{ url: string; mimeType: string; fileName: string }> {
  const asset = await resolveMediaAccess(prisma, userId, assetPublicId);
  const mimeType = asset.mimeType || 'application/octet-stream';
  const fileName = asset.objectKey.split('/').at(-1) || assetPublicId;

  if (asset.storageProvider === 'oss' && !asset.objectKey.startsWith('demo/')) {
    const cfg = loadOssEnvConfig();
    if (cfg) {
      const client = createOssClient(cfg);
      return {
        url: client.signatureUrl(asset.objectKey, {
          expires: Number(process.env.OSS_SIGNED_URL_TTL_SECONDS ?? 3600),
          method: 'GET',
        }),
        mimeType,
        fileName,
      };
    }
  }

  if (asset.url && /^https?:\/\//i.test(asset.url)) {
    return { url: asset.url, mimeType, fileName };
  }

  throw new Error(
    `Cannot resolve Provider URL for ${assetPublicId} (provider=${asset.storageProvider}, key=${asset.objectKey})`,
  );
}

/**
 * Produce a URL Omni can fetch, or a data: URL for local/demo assets.
 * Prefer base64 data URLs for non-public demo assets — DashScope cannot pull private OSS or missing objects.
 */
export async function resolveVideoSourceForOmni(
  prisma: PrismaClient,
  userId: bigint,
  assetPublicId: string,
): Promise<{ kind: 'url' | 'data'; value: string; mimeType: string }> {
  const asset = await resolveMediaAccess(prisma, userId, assetPublicId);
  const mime = asset.mimeType || 'video/mp4';
  const preferData =
    process.env.VIRAL_COPY_OMNI_PREFER_DATA_URL === 'true' ||
    asset.storageProvider === 'cdn' ||
    asset.storageProvider === 'local' ||
    asset.objectKey.startsWith('demo/');

  const demoPath = process.env.VIRAL_COPY_DEMO_VIDEO_PATH?.trim();
  const tryDemoData = async () => {
    if (!demoPath) return null;
    const fs = await import('node:fs/promises');
    const buf = await fs.readFile(demoPath);
    return {
      kind: 'data' as const,
      value: `data:video/mp4;base64,${buf.toString('base64')}`,
      mimeType: 'video/mp4',
    };
  };

  // Demo / local assets: always use local demo file or file:// when available
  if (preferData) {
    if (asset.url && asset.url.startsWith('file://')) {
      const fs = await import('node:fs/promises');
      const path = asset.url.replace(/^file:\/\//, '');
      const buf = await fs.readFile(path);
      return {
        kind: 'data',
        value: `data:${mime};base64,${buf.toString('base64')}`,
        mimeType: mime,
      };
    }
    const demo = await tryDemoData();
    if (demo) return demo;
  }

  // Public http(s) URL (must be fetchable by DashScope)
  if (asset.url && /^https?:\/\//i.test(asset.url)) {
    return { kind: 'url', value: asset.url, mimeType: mime };
  }

  // Real OSS objects: signed URL (object must exist in bucket)
  if (asset.storageProvider === 'oss') {
    const cfg = loadOssEnvConfig();
    if (cfg && !asset.objectKey.startsWith('demo/')) {
      const client = createOssClient(cfg);
      const signed = client.signatureUrl(asset.objectKey, {
        expires: Number(process.env.OSS_SIGNED_URL_TTL_SECONDS ?? 3600),
        method: 'GET',
      });
      return { kind: 'url', value: signed, mimeType: mime };
    }
  }

  const demo = await tryDemoData();
  if (demo) return demo;

  throw new Error(
    `Cannot resolve playable video for asset ${assetPublicId} (provider=${asset.storageProvider}, key=${asset.objectKey}). Upload a real video to OSS or set VIRAL_COPY_DEMO_VIDEO_PATH.`,
  );
}

/**
 * Resolve an image asset to a fetchable http(s) URL or data URL + raw bytes when available.
 * Used by viral_copy product/character/storyboard image steps.
 */
export async function resolveImageSource(
  prisma: PrismaClient,
  userId: bigint,
  assetPublicId: string,
): Promise<{ kind: 'url' | 'data'; value: string; mimeType: string; bytes?: Buffer }> {
  const asset = await resolveMediaAccess(prisma, userId, assetPublicId);
  const mime = asset.mimeType || 'image/png';

  if (asset.url && asset.url.startsWith('file://')) {
    const fs = await import('node:fs/promises');
    const path = asset.url.replace(/^file:\/\//, '');
    const buf = await fs.readFile(path);
    return {
      kind: 'data',
      value: `data:${mime};base64,${buf.toString('base64')}`,
      mimeType: mime,
      bytes: buf,
    };
  }

  if (asset.url && /^https?:\/\//i.test(asset.url)) {
    try {
      const res = await fetch(asset.url, {
        signal: AbortSignal.timeout(Number(process.env.IMAGE_REF_FETCH_TIMEOUT_MS ?? 60_000)),
      });
      if (res.ok) {
        const buf = Buffer.from(await res.arrayBuffer());
        const ct = (res.headers.get('content-type') ?? mime).split(';')[0].trim();
        return { kind: 'url', value: asset.url, mimeType: ct, bytes: buf };
      }
    } catch {
      // fall through — may still use URL if provider can fetch it
    }
    return { kind: 'url', value: asset.url, mimeType: mime };
  }

  if (asset.storageProvider === 'oss' && !asset.objectKey.startsWith('demo/')) {
    const cfg = loadOssEnvConfig();
    if (cfg) {
      const client = createOssClient(cfg);
      const signed = client.signatureUrl(asset.objectKey, {
        expires: Number(process.env.OSS_SIGNED_URL_TTL_SECONDS ?? 3600),
        method: 'GET',
      });
      try {
        const res = await fetch(signed, {
          signal: AbortSignal.timeout(Number(process.env.IMAGE_REF_FETCH_TIMEOUT_MS ?? 60_000)),
        });
        if (res.ok) {
          const buf = Buffer.from(await res.arrayBuffer());
          const ct = (res.headers.get('content-type') ?? mime).split(';')[0].trim();
          return { kind: 'url', value: signed, mimeType: ct, bytes: buf };
        }
      } catch {
        // return signed URL for remote providers that can pull it
      }
      return { kind: 'url', value: signed, mimeType: mime };
    }
  }

  throw new Error(
    `Cannot resolve image bytes for asset ${assetPublicId} (provider=${asset.storageProvider}, key=${asset.objectKey})`,
  );
}

export type { OssEnvConfig };
