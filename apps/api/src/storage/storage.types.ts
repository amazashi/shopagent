export type UploadPurpose = 'product' | 'avatar' | 'reference' | 'audio' | 'video' | 'explore';

export type CreateUploadIntentInput = {
  assetId: string;
  userId: bigint;
  fileName: string;
  mimeType: string;
  size: number;
  purpose: UploadPurpose;
};

export type UploadIntent = {
  uploadUrl: string;
  headers?: Record<string, string>;
  expiresAt: Date;
  objectKey: string;
  bucket: string;
  provider: string;
};

export type CompleteUploadInput = {
  assetId: string;
  userId: bigint;
  etag?: string;
};

export type StorageObjectRef = {
  bucket: string;
  objectKey: string;
  provider: string;
};

export interface StorageProvider {
  readonly name: string;
  createUploadIntent(input: CreateUploadIntentInput): Promise<UploadIntent>;
  completeUpload(ref: StorageObjectRef, input: CompleteUploadInput): Promise<{ previewUrl: string }>;
  deleteObject(ref: StorageObjectRef): Promise<void>;
}

export const STORAGE_PROVIDER = Symbol('STORAGE_PROVIDER');
