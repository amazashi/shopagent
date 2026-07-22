import { assetsApi, type Asset, type UploadUrlRequest } from '@/api/assets';

export interface UploadProgress {
  percent: number;
  phase: 'preparing' | 'uploading' | 'completing';
}

export interface UploadResult {
  assetId: string;
  previewUrl: string;
  mimeType: string;
  asset: Asset;
  revokePreview: () => void;
}

function isMockUploadUrl(url: string) {
  return url.startsWith('mock://');
}

function simulateProgress(
  onProgress: ((progress: UploadProgress) => void) | undefined,
  from: number,
  to: number,
  durationMs: number,
) {
  return new Promise<void>((resolve) => {
    if (!onProgress) {
      setTimeout(resolve, durationMs);
      return;
    }

    const started = Date.now();
    onProgress({ percent: from, phase: 'uploading' });

    const timer = window.setInterval(() => {
      const elapsed = Date.now() - started;
      const ratio = Math.min(elapsed / durationMs, 1);
      const percent = Math.round(from + (to - from) * ratio);
      onProgress({ percent, phase: 'uploading' });
      if (ratio >= 1) {
        window.clearInterval(timer);
        resolve();
      }
    }, 80);
  });
}

export async function uploadFile(
  file: File,
  purpose: UploadUrlRequest['purpose'],
  onProgress?: (progress: UploadProgress) => void,
): Promise<UploadResult> {
  onProgress?.({ percent: 0, phase: 'preparing' });

  const intent = await assetsApi.createUploadUrl({
    fileName: file.name,
    mimeType: file.type || 'application/octet-stream',
    size: file.size,
    purpose,
  });

  try {
    if (!isMockUploadUrl(intent.uploadUrl)) {
      const response = await fetch(intent.uploadUrl, {
        method: 'PUT',
        headers: {
          'Content-Type': file.type || 'application/octet-stream',
          ...intent.headers,
        },
        body: file,
      });
      if (!response.ok) {
        throw new Error(`Upload failed (HTTP ${response.status})`);
      }
    } else {
      await simulateProgress(onProgress, 5, 85, 600);
    }

    onProgress?.({ percent: 90, phase: 'completing' });
    const asset = await assetsApi.completeUpload({ assetId: intent.assetId });
    onProgress?.({ percent: 100, phase: 'completing' });

    const localPreview = URL.createObjectURL(file);
    const previewUrl = asset.previewUrl || localPreview;
    const usesLocalPreview = previewUrl === localPreview;
    if (!usesLocalPreview) URL.revokeObjectURL(localPreview);

    return {
      assetId: asset.id,
      // Prefer the completed OSS URL so uploaded parameters can survive refresh.
      // The local object URL remains a fallback for local/mock storage.
      previewUrl,
      mimeType: asset.mimeType || file.type || 'application/octet-stream',
      asset,
      revokePreview: () => {
        if (usesLocalPreview) URL.revokeObjectURL(localPreview);
      },
    };
  } catch (error) {
    // Release the server-side upload slot when PUT/complete fails. Cleanup is
    // best-effort so the original upload error remains visible to the user.
    await assetsApi.delete(intent.assetId).catch(() => undefined);
    throw error;
  }
}
