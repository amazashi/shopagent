import OSS from 'ali-oss';

export type OssEnvConfig = {
  endpoint: string;
  bucket: string;
  region: string;
  accessKeyId: string;
  accessKeySecret: string;
  publicBaseUrl: string;
  publicRead: boolean;
  signedUrlTtlSeconds: number;
  requestTimeoutMs: number;
};

export function loadOssEnvConfig(): OssEnvConfig | null {
  const accessKeyId = process.env.OSS_ACCESS_KEY_ID?.trim();
  const accessKeySecret = process.env.OSS_ACCESS_KEY_SECRET?.trim();
  if (!accessKeyId || !accessKeySecret) {
    return null;
  }

  const endpoint = (process.env.OSS_ENDPOINT ?? 'oss-cn-hongkong.aliyuncs.com').trim();
  const bucket = (process.env.OSS_BUCKET ?? 'onevice').trim();
  const region = (process.env.OSS_REGION ?? 'oss-cn-hongkong').trim();
  const publicBaseUrl = (
    process.env.OSS_PUBLIC_BASE_URL ?? `https://${bucket}.${endpoint}`
  ).replace(/\/$/, '');

  return {
    endpoint,
    bucket,
    region,
    accessKeyId,
    accessKeySecret,
    publicBaseUrl,
    publicRead: process.env.OSS_PUBLIC_READ === 'true',
    signedUrlTtlSeconds: Number(process.env.OSS_SIGNED_URL_TTL_SECONDS ?? `${7 * 24 * 3600}`),
    requestTimeoutMs: Number(process.env.OSS_REQUEST_TIMEOUT_MS ?? 180_000),
  };
}

export function createOssClient(cfg: OssEnvConfig): OSS {
  return new OSS({
    region: cfg.region,
    accessKeyId: cfg.accessKeyId,
    accessKeySecret: cfg.accessKeySecret,
    bucket: cfg.bucket,
    endpoint: cfg.endpoint,
    secure: true,
    timeout: cfg.requestTimeoutMs,
  });
}

export function buildPublicObjectUrl(publicBaseUrl: string, objectKey: string): string {
  const encoded = objectKey
    .split('/')
    .map((part) => encodeURIComponent(part))
    .join('/');
  return `${publicBaseUrl}/${encoded}`;
}

export function isOssIngestEnabled(): boolean {
  return process.env.STORAGE_PROVIDER === 'oss' && loadOssEnvConfig() !== null;
}
