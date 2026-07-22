import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import OSS from 'ali-oss';
import { BusinessException } from '../common/business.exception';
import {
  buildObjectKey,
  buildPublicObjectUrl,
  loadOssConfig,
  type OssConfig,
} from './oss.config';
import type {
  CompleteUploadInput,
  CreateUploadIntentInput,
  StorageObjectRef,
  StorageProvider,
  UploadIntent,
} from './storage.types';

/**
 * Local dev storage — no OSS required.
 * Returns mock:// upload URLs (frontend skips PUT, same as MSW).
 * Swap to OssStorageProvider when OSS credentials are ready.
 */
@Injectable()
export class LocalStorageProvider implements StorageProvider {
  readonly name = 'local';

  constructor(private readonly config: ConfigService) {}

  async createUploadIntent(input: CreateUploadIntentInput): Promise<UploadIntent> {
    const bucket = 'local-dev';
    const objectKey = `${input.purpose}/${input.userId}/${input.assetId}/${input.fileName}`;
    const expiresAt = new Date(Date.now() + 15 * 60_000);

    return {
      provider: this.name,
      bucket,
      objectKey,
      uploadUrl: `mock://upload/${input.assetId}`,
      headers: { 'Content-Type': input.mimeType },
      expiresAt,
    };
  }

  async completeUpload(
    ref: StorageObjectRef,
    input: CompleteUploadInput,
  ): Promise<{ previewUrl: string }> {
    void ref;
    void input;
    const base = this.config.get<string>('API_PUBLIC_BASE_URL', 'http://localhost:5321/v1');
    return { previewUrl: `${base}/assets/${input.assetId}/preview` };
  }

  async deleteObject(ref: StorageObjectRef): Promise<void> {
    void ref;
  }
}

/**
 * Aliyun OSS — presigned PUT upload + HEAD verify + delete.
 *
 * Required env:
 *   OSS_ENDPOINT, OSS_BUCKET, OSS_ACCESS_KEY_ID, OSS_ACCESS_KEY_SECRET
 * Optional:
 *   OSS_REGION, OSS_PUBLIC_BASE_URL, OSS_PUBLIC_READ, OSS_UPLOAD_URL_EXPIRES_SECONDS
 */
@Injectable()
export class OssStorageProvider implements StorageProvider {
  readonly name = 'oss';
  private readonly cfg: OssConfig | null;
  private client: OSS | null = null;

  constructor(private readonly config: ConfigService) {
    this.cfg = loadOssConfig(config);
  }

  isConfigured(): boolean {
    return this.cfg !== null;
  }

  private ensureReady(): OssConfig {
    if (!this.cfg) {
      throw new BusinessException(
        'SERVER_ERROR',
        'OSS storage is not configured. Set OSS_ACCESS_KEY_ID and OSS_ACCESS_KEY_SECRET.',
      );
    }
    return this.cfg;
  }

  private getClient(cfg: OssConfig): OSS {
    if (!this.client) {
      this.client = new OSS({
        region: cfg.region,
        accessKeyId: cfg.accessKeyId,
        accessKeySecret: cfg.accessKeySecret,
        bucket: cfg.bucket,
        endpoint: cfg.endpoint,
        secure: true,
      });
    }
    return this.client;
  }

  async createUploadIntent(input: CreateUploadIntentInput): Promise<UploadIntent> {
    const cfg = this.ensureReady();
    const client = this.getClient(cfg);
    const objectKey = buildObjectKey(input);
    const expiresAt = new Date(Date.now() + cfg.uploadUrlExpiresSeconds * 1000);

    const uploadUrl = client.signatureUrl(objectKey, {
      method: 'PUT',
      expires: cfg.uploadUrlExpiresSeconds,
      'Content-Type': input.mimeType,
    });

    return {
      provider: this.name,
      bucket: cfg.bucket,
      objectKey,
      uploadUrl,
      headers: { 'Content-Type': input.mimeType },
      expiresAt,
    };
  }

  async completeUpload(
    ref: StorageObjectRef,
    input: CompleteUploadInput,
  ): Promise<{ previewUrl: string }> {
    void input;
    const cfg = this.ensureReady();
    const client = this.getClient(cfg);

    try {
      await client.head(ref.objectKey);
    } catch {
      throw new BusinessException('VALIDATION_ERROR', '文件尚未上传完成，请重试');
    }

    const previewUrl = cfg.publicRead
      ? buildPublicObjectUrl(cfg.publicBaseUrl, ref.objectKey)
      : client.signatureUrl(ref.objectKey, { expires: cfg.signedUrlTtlSeconds });

    return { previewUrl };
  }

  createReadUrl(ref: StorageObjectRef): string {
    const cfg = this.ensureReady();
    const client = this.getClient(cfg);
    return cfg.publicRead
      ? buildPublicObjectUrl(cfg.publicBaseUrl, ref.objectKey)
      : client.signatureUrl(ref.objectKey, { expires: cfg.signedUrlTtlSeconds });
  }

  async deleteObject(ref: StorageObjectRef): Promise<void> {
    const cfg = this.ensureReady();
    const client = this.getClient(cfg);
    try {
      await client.delete(ref.objectKey);
    } catch (error) {
      const status = (error as { status?: number })?.status;
      if (status === 404) return;
      throw error;
    }
  }
}
