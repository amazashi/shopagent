import type { ConfigService } from '@nestjs/config';

export type OssConfig = {
  endpoint: string;
  bucket: string;
  region: string;
  accessKeyId: string;
  accessKeySecret: string;
  publicBaseUrl: string;
  publicRead: boolean;
  uploadUrlExpiresSeconds: number;
  signedUrlTtlSeconds: number;
};

export function loadOssConfig(config: ConfigService): OssConfig | null {
  const accessKeyId = config.get<string>('OSS_ACCESS_KEY_ID')?.trim();
  const accessKeySecret = config.get<string>('OSS_ACCESS_KEY_SECRET')?.trim();
  if (!accessKeyId || !accessKeySecret) {
    return null;
  }

  const endpoint = config.get<string>('OSS_ENDPOINT', 'oss-cn-hongkong.aliyuncs.com').trim();
  const bucket = config.get<string>('OSS_BUCKET', 'onevice').trim();
  const region = config.get<string>('OSS_REGION', 'oss-cn-hongkong').trim();
  const publicBaseUrl = (
    config.get<string>('OSS_PUBLIC_BASE_URL') ?? `https://${bucket}.${endpoint}`
  ).replace(/\/$/, '');

  return {
    endpoint,
    bucket,
    region,
    accessKeyId,
    accessKeySecret,
    publicBaseUrl,
    publicRead: config.get<string>('OSS_PUBLIC_READ', 'false') === 'true',
    uploadUrlExpiresSeconds: Number(config.get<string>('OSS_UPLOAD_URL_EXPIRES_SECONDS', '900')),
    signedUrlTtlSeconds: Number(config.get<string>('OSS_SIGNED_URL_TTL_SECONDS', `${7 * 24 * 3600}`)),
  };
}

export function buildObjectKey(input: {
  purpose: string;
  userId: bigint;
  assetId: string;
  fileName: string;
}): string {
  const safeName = input.fileName.replace(/[^\w.\-()+ ]/g, '_');
  return `${input.purpose}/${input.userId.toString()}/${input.assetId}/${safeName}`;
}

export function buildPublicObjectUrl(publicBaseUrl: string, objectKey: string): string {
  const encoded = objectKey
    .split('/')
    .map((part) => encodeURIComponent(part))
    .join('/');
  return `${publicBaseUrl}/${encoded}`;
}
