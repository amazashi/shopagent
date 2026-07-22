import { apiDelete, apiGet, apiPost } from '@/shared/http';

export interface UploadUrlRequest {
  fileName: string;
  mimeType: string;
  size: number;
  purpose: 'product' | 'avatar' | 'reference' | 'audio' | 'video';
}

export interface UploadUrlResponse {
  assetId: string;
  uploadUrl: string;
  headers?: Record<string, string>;
  expiresAt: string;
}

export interface CompleteUploadRequest {
  assetId: string;
  etag?: string;
}

export interface Asset {
  id: string;
  mimeType: string;
  size: number;
  previewUrl?: string;
  status: 'uploading' | 'scanning' | 'ready' | 'failed';
}

export interface LibraryAsset {
  id: string;
  name: string;
  kind: 'avatar' | 'voice' | 'image' | 'video' | 'audio';
  purpose: string;
  previewUrl?: string;
  status: 'generating' | 'ready' | 'failed';
  scope?: 'public' | 'mine';
  gradient?: string;
}

export const assetsApi = {
  list(params?: { kind?: string; purpose?: string; scope?: string }) {
    return apiGet<{ items: LibraryAsset[] }>('/assets', { params });
  },

  createUploadUrl(payload: UploadUrlRequest) {
    return apiPost<UploadUrlResponse>('/assets/upload-url', payload);
  },

  completeUpload(payload: CompleteUploadRequest) {
    return apiPost<Asset>('/assets/complete', payload);
  },

  delete(assetId: string) {
    return apiDelete<void>(`/assets/${assetId}`);
  },
};
