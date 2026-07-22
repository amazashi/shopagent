import { useNavigate } from 'react-router-dom';
import type { Dispatch, SetStateAction } from 'react';
import { usePersistentFeatureState } from '@/hooks/useFeatureParameters';
import type { UploadedAsset } from '@/hooks/useFileUpload';
import type { GenerationTask } from '@/types/domain';

interface GeneratedImageActionsProps {
  task: GenerationTask | null;
  onUseForEdit?: Dispatch<SetStateAction<UploadedAsset[]>>;
}

function toGeneratedAsset(task: GenerationTask | null): UploadedAsset | null {
  if (task?.status !== 'succeeded') return null;
  const assetId = task.output?.assetIds?.[0];
  const previewUrl = task.output?.previewUrl ?? task.output?.imageUrls?.[0];
  if (!assetId || !previewUrl) return null;

  const extension = previewUrl.match(/\.(png|jpe?g|webp)(?:\?|$)/i)?.[1]?.toLowerCase();
  const normalizedExtension = extension === 'jpeg' ? 'jpg' : extension ?? 'png';
  const mimeType = normalizedExtension === 'jpg' ? 'image/jpeg' : `image/${normalizedExtension}`;
  return {
    assetId,
    previewUrl,
    fileName: `${assetId}.${normalizedExtension}`,
    mimeType,
    mediaType: 'image',
  };
}

export function GeneratedImageActions({
  task,
  onUseForEdit,
}: GeneratedImageActionsProps) {
  const navigate = useNavigate();
  const [, setFrameAssets] = usePersistentFeatureState<UploadedAsset[]>(
    'image_to_video',
    'frameAssets',
    [],
  );
  const [, setEditAssets] = usePersistentFeatureState<UploadedAsset[]>(
    'image_edit',
    'imageAssets',
    [],
  );
  const [, setGalleryUploadAsset] = usePersistentFeatureState<UploadedAsset | null>(
    'gallery',
    'uploadAsset',
    null,
  );
  const asset = toGeneratedAsset(task);

  if (!asset) return null;

  const openVideo = () => {
    setFrameAssets((current) => [asset, ...current.slice(1, 2)]);
    navigate('/free-mode/video/image-video');
  };

  const openEdit = () => {
    (onUseForEdit ?? setEditAssets)([asset]);
    navigate('/free-mode/image/edit-image');
  };

  const openLibrary = () => {
    setGalleryUploadAsset(asset);
    navigate('/gallery');
  };

  return (
    <div className="ws-image-result-actions" aria-label="Generated image actions">
      <button type="button" onClick={openVideo} aria-label="Use image for video">
        video
      </button>
      <button type="button" onClick={openEdit} aria-label="Edit generated image">
        edit
      </button>
      <button type="button" onClick={openLibrary} aria-label="Add generated image to library">
        library
      </button>
    </div>
  );
}
