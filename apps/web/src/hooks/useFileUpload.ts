import { useCallback, useEffect, useRef, useState } from 'react';
import type { UploadUrlRequest } from '@/api/assets';
import { uploadFile, type UploadProgress, type UploadResult } from '@/shared/upload/upload-service';

export interface UploadedAsset {
  assetId: string;
  previewUrl: string;
  fileName: string;
  mimeType: string;
  mediaType: 'image' | 'video' | 'audio' | 'file';
}

function getMediaType(mimeType: string): UploadedAsset['mediaType'] {
  if (mimeType.startsWith('image/')) return 'image';
  if (mimeType.startsWith('video/')) return 'video';
  if (mimeType.startsWith('audio/')) return 'audio';
  return 'file';
}

export function useFileUpload(purpose: UploadUrlRequest['purpose']) {
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState<UploadProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const revokersRef = useRef<Array<() => void>>([]);

  useEffect(() => {
    const revokers = revokersRef.current;
    return () => {
      revokers.forEach((revoke) => revoke());
      revokers.length = 0;
    };
  }, []);

  const upload = useCallback(
    async (file: File): Promise<UploadedAsset | null> => {
      setUploading(true);
      setError(null);
      setProgress({ percent: 0, phase: 'preparing' });

      try {
        const result: UploadResult = await uploadFile(file, purpose, setProgress);
        revokersRef.current.push(result.revokePreview);
        return {
          assetId: result.assetId,
          previewUrl: result.previewUrl,
          fileName: file.name,
          mimeType: result.mimeType,
          mediaType: getMediaType(result.mimeType),
        };
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Upload failed');
        return null;
      } finally {
        setUploading(false);
        setProgress(null);
      }
    },
    [purpose],
  );

  const revokeAll = useCallback(() => {
    revokersRef.current.forEach((revoke) => revoke());
    revokersRef.current = [];
  }, []);

  return { upload, uploading, progress, error, revokeAll };
}
