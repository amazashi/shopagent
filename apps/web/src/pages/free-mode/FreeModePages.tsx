import { useCallback, useEffect, useState } from 'react';
import {
  AspectRatioField,
  ResolutionField,
  TextAreaField,
  ToggleField,
  UploadField,
  VideoPreview,
} from '../../components/ecommerce/EcommerceFormFields';
import {
  AiRewritingQuantityRow,
  FreeModeDurationField,
  ImageResolutionField,
  SeedField,
} from '../../components/free-mode/FreeModeFormFields';
import { FreeModeShell } from '../../components/free-mode/FreeModeShell';
import { GeneratedImageActions } from '../../components/free-mode/GeneratedImageActions';
import { GenerationFooter } from '@/features/generation/GenerationFooter';
import { getAuthErrorMessage } from '@/features/auth/AuthProvider';
import { useGenerationForm } from '@/hooks/useGenerationForm';
import type { UploadedAsset } from '@/hooks/useFileUpload';
import {
  useClearFeatureParameters,
  usePersistentFeatureState,
} from '@/hooks/useFeatureParameters';
import { useI18n } from '../../i18n/context';

const FEATURE_CODE = 'text_to_image';

export function FreeModeHubPage() {
  return <FreeModeTextVideoPage />;
}

export function FreeModeTextVideoPage() {
  const featureCode = 'text_to_video';
  const { locale } = useI18n();
  const [prompt, setPrompt] = usePersistentFeatureState(featureCode, 'prompt', '');
  const clearParameters = useClearFeatureParameters(featureCode);

  const buildQuotePayload = useCallback(() => {
    if (!prompt.trim()) return null;
    return { duration: 5, resolution: '720P', featureMultiplier: 1 };
  }, [prompt]);

  const buildInput = useCallback(() => ({ prompt: prompt.trim(), duration: 5 }), [prompt]);

  const gen = useGenerationForm({
    featureCode,
    defaultModelCode: 'wan2.7-t2v',
    buildQuotePayload,
    buildInput,
  });

  const displayError = gen.error ? getAuthErrorMessage(new Error(gen.error), locale) : null;

  return (
    <FreeModeShell
      featureCode={featureCode}
      mode="video"
      preview={<VideoPreview task={gen.activeTask} loading={gen.generating} mediaType="video" />}
      withModel={false}
      actions={
        <GenerationFooter
          quote={gen.quote}
          quoting={gen.quoting}
          locale={locale}
          models={gen.models}
          modelCode={gen.modelCode}
          onModelChange={gen.setModelCode}
          modelsLoading={gen.modelsLoading}
          points={68}
          onGenerate={() => void gen.generate()}
          generating={gen.generating}
          disabled={!gen.canGenerate || !prompt.trim()}
          onClear={() => {
            clearParameters();
            gen.reset();
          }}
          error={displayError}
        />
      }
    >
      <TextAreaField
        label="inspiration prompt"
        placeholder="Please enter"
        showClear
        value={prompt}
        onChange={setPrompt}
      />
      <SeedField />
      <ResolutionField name="fm-text-video-resolution" />
      <AspectRatioField />
      <FreeModeDurationField defaultValue={5} />
    </FreeModeShell>
  );
}

export function FreeModeImageVideoPage() {
  const featureCode = 'image_to_video';
  const { locale } = useI18n();
  const [prompt, setPrompt] = usePersistentFeatureState(featureCode, 'prompt', '');
  const [frameAssets, setFrameAssets] = usePersistentFeatureState<UploadedAsset[]>(featureCode, 'frameAssets', []);
  const clearParameters = useClearFeatureParameters(featureCode);

  const buildQuotePayload = useCallback(() => {
    if (!prompt.trim() || frameAssets.length === 0) return null;
    return { duration: 5, resolution: '720P', featureMultiplier: 1 };
  }, [prompt, frameAssets.length]);

  const buildInput = useCallback(
    () => ({
      prompt: prompt.trim(),
      frameAssetIds: frameAssets.map((asset) => asset.assetId),
      duration: 5,
    }),
    [prompt, frameAssets],
  );

  const gen = useGenerationForm({
    featureCode,
    defaultModelCode: 'wan2.7-t2v',
    buildQuotePayload,
    buildInput,
  });

  const selectedModel = gen.models.find((model) => model.modelId === gen.modelCode);
  const maxFrameAssets = selectedModel
    ? selectedModel.supportsFirstLastFrame
      ? 2
      : 1
    : 2;

  useEffect(() => {
    if (frameAssets.length > maxFrameAssets) {
      setFrameAssets(frameAssets.slice(0, maxFrameAssets));
    }
  }, [frameAssets, maxFrameAssets, setFrameAssets]);

  const displayError = gen.error ? getAuthErrorMessage(new Error(gen.error), locale) : null;

  return (
    <FreeModeShell
      featureCode={featureCode}
      mode="video"
      preview={<VideoPreview task={gen.activeTask} loading={gen.generating} mediaType="video" />}
      withModel={false}
      actions={
        <GenerationFooter
          quote={gen.quote}
          quoting={gen.quoting}
          locale={locale}
          models={gen.models}
          modelCode={gen.modelCode}
          onModelChange={gen.setModelCode}
          modelsLoading={gen.modelsLoading}
          points={68}
          onGenerate={() => void gen.generate()}
          generating={gen.generating}
          disabled={!gen.canGenerate || !prompt.trim() || frameAssets.length === 0}
          onClear={() => {
            clearParameters();
            gen.reset();
          }}
          error={displayError}
        />
      }
    >
      <UploadField
        label={
          maxFrameAssets === 2
            ? 'Upload First Frame or First & Last Frames'
            : 'Upload First Frame'
        }
        hint={
          maxFrameAssets === 2
            ? 'The first image is the first frame; the second image is the last frame. Maximum 2 images.'
            : 'The current model does not support first and last frames. Upload 1 first-frame image only.'
        }
        multi
        purpose="reference"
        assets={frameAssets}
        onAssetsChange={setFrameAssets}
        maxAssets={maxFrameAssets}
        accept="image/*"
      />
      <TextAreaField
        label="Describe the core content, style, and selling points of the video."
        placeholder="Please enter"
        showClear
        value={prompt}
        onChange={setPrompt}
      />
      <SeedField />
      <ResolutionField name="fm-image-video-resolution" />
      <FreeModeDurationField defaultValue={5} />
    </FreeModeShell>
  );
}

export function FreeModeReferenceVideoPage() {
  const featureCode = 'reference_video';
  const { locale } = useI18n();
  const [prompt, setPrompt] = usePersistentFeatureState(featureCode, 'prompt', '');
  const [refImageAssets, setRefImageAssets] = usePersistentFeatureState<UploadedAsset[]>(featureCode, 'refImageAssets', []);
  const [refVideoAssets, setRefVideoAssets] = usePersistentFeatureState<UploadedAsset[]>(featureCode, 'refVideoAssets', []);
  const [refAudioAssets, setRefAudioAssets] = usePersistentFeatureState<UploadedAsset[]>(featureCode, 'refAudioAssets', []);
  const [sourcePreview, setSourcePreview] = useState<UploadedAsset | null>(null);
  const clearParameters = useClearFeatureParameters(featureCode);

  const buildQuotePayload = useCallback(() => {
    if (
      !prompt.trim() ||
      refImageAssets.length + refVideoAssets.length + refAudioAssets.length === 0
    ) {
      return null;
    }
    return { duration: 5, resolution: '720P', featureMultiplier: 1.5 };
  }, [prompt, refImageAssets.length, refVideoAssets.length, refAudioAssets.length]);

  const buildInput = useCallback(
    () => ({
      prompt: prompt.trim(),
      referenceImageAssetIds: refImageAssets.map((asset) => asset.assetId),
      referenceVideoAssetIds: refVideoAssets.map((asset) => asset.assetId),
      referenceAudioAssetIds: refAudioAssets.map((asset) => asset.assetId),
      referenceVideoAssetId: refVideoAssets[0]?.assetId,
      referenceAudioAssetId: refAudioAssets[0]?.assetId,
      duration: 5,
    }),
    [prompt, refImageAssets, refVideoAssets, refAudioAssets],
  );

  const gen = useGenerationForm({
    featureCode,
    defaultModelCode: 'wan2.7-t2v',
    buildQuotePayload,
    buildInput,
  });

  const selectedModel = gen.models.find((model) => model.modelId === gen.modelCode);
  const imageBaseLimit = selectedModel?.maxReferenceImages ?? 0;
  const videoBaseLimit = selectedModel?.maxReferenceVideos ?? 0;
  const audioBaseLimit = selectedModel?.maxReferenceAudios ?? 0;
  const mediaTotalLimit = selectedModel?.maxReferenceMediaTotal;
  const imageUploadLimit = selectedModel
    ? Math.min(
        imageBaseLimit,
        mediaTotalLimit == null
          ? imageBaseLimit
          : Math.max(0, mediaTotalLimit - refVideoAssets.length),
      )
    : undefined;
  const videoUploadLimit = selectedModel
    ? Math.min(
        videoBaseLimit,
        mediaTotalLimit == null
          ? videoBaseLimit
          : Math.max(0, mediaTotalLimit - refImageAssets.length),
      )
    : undefined;
  const audioUploadLimit = selectedModel ? audioBaseLimit : undefined;
  const uploadLimitHint = (kind: string, limit: number) => {
    if (!selectedModel) return 'Loading model upload limits...';
    return limit === 0
      ? `The current model does not support reference ${kind}.`
      : `Maximum ${limit} reference ${kind} for the current model.`;
  };

  useEffect(() => {
    if (!selectedModel) return;
    const nextImages = refImageAssets.slice(0, imageBaseLimit);
    const remainingMedia =
      mediaTotalLimit == null
        ? videoBaseLimit
        : Math.max(0, mediaTotalLimit - nextImages.length);
    const nextVideos = refVideoAssets.slice(
      0,
      Math.min(videoBaseLimit, remainingMedia),
    );
    const nextAudios = refAudioAssets.slice(0, audioBaseLimit);
    if (nextImages.length !== refImageAssets.length) setRefImageAssets(nextImages);
    if (nextVideos.length !== refVideoAssets.length) setRefVideoAssets(nextVideos);
    if (nextAudios.length !== refAudioAssets.length) setRefAudioAssets(nextAudios);
    if (
      sourcePreview &&
      !nextVideos.some((asset) => asset.assetId === sourcePreview.assetId)
    ) {
      setSourcePreview(null);
    }
  }, [
    selectedModel,
    imageBaseLimit,
    videoBaseLimit,
    audioBaseLimit,
    mediaTotalLimit,
    refImageAssets,
    refVideoAssets,
    refAudioAssets,
    sourcePreview,
    setRefImageAssets,
    setRefVideoAssets,
    setRefAudioAssets,
  ]);

  const displayError = gen.error ? getAuthErrorMessage(new Error(gen.error), locale) : null;

  return (
    <FreeModeShell
      featureCode={featureCode}
      mode="video"
      preview={
        <VideoPreview
          image={sourcePreview?.previewUrl}
          task={gen.activeTask}
          loading={gen.generating}
          mediaType="video"
        />
      }
      withModel={false}
      actions={
        <GenerationFooter
          quote={gen.quote}
          quoting={gen.quoting}
          locale={locale}
          models={gen.models}
          modelCode={gen.modelCode}
          onModelChange={gen.setModelCode}
          modelsLoading={gen.modelsLoading}
          points={68}
          onGenerate={() => void gen.generate()}
          generating={gen.generating}
          disabled={
            !gen.canGenerate ||
            !prompt.trim() ||
            refImageAssets.length + refVideoAssets.length + refAudioAssets.length === 0
          }
          onClear={() => {
            clearParameters();
            setSourcePreview(null);
            gen.reset();
          }}
          error={displayError}
        />
      }
    >
      <UploadField
        label="Upload Reference Image"
        hint={uploadLimitHint('images', imageBaseLimit)}
        multi
        purpose="reference"
        assets={refImageAssets}
        onAssetsChange={setRefImageAssets}
        maxAssets={imageUploadLimit}
        accept="image/*"
        disabled={Boolean(selectedModel && imageBaseLimit === 0)}
      />
      <UploadField
        label="Upload Reference Video"
        hint={uploadLimitHint('videos', videoBaseLimit)}
        multi
        purpose="video"
        assets={refVideoAssets}
        onAssetsChange={setRefVideoAssets}
        selectedAssetId={sourcePreview?.assetId}
        onAssetPreview={setSourcePreview}
        maxAssets={videoUploadLimit}
        accept="video/*"
        disabled={Boolean(selectedModel && videoBaseLimit === 0)}
      />
      <UploadField
        label="Upload Reference Audio"
        hint={uploadLimitHint('audio files', audioBaseLimit)}
        multi
        purpose="audio"
        assets={refAudioAssets}
        onAssetsChange={setRefAudioAssets}
        maxAssets={audioUploadLimit}
        accept="audio/*"
        disabled={Boolean(selectedModel && audioBaseLimit === 0)}
      />
      <TextAreaField
        label="Describe the core content, style, and selling points of the video."
        placeholder="Please enter"
        showClear
        value={prompt}
        onChange={setPrompt}
      />
      <SeedField />
      <ResolutionField name="fm-reference-resolution" />
      <AspectRatioField />
      <FreeModeDurationField defaultValue={5} />
    </FreeModeShell>
  );
}

export function FreeModeEditVideosPage() {
  const featureCode = 'video_edit';
  const { locale } = useI18n();
  const [prompt, setPrompt] = usePersistentFeatureState(featureCode, 'prompt', '');
  const [videoAssets, setVideoAssets] = usePersistentFeatureState<UploadedAsset[]>(featureCode, 'videoAssets', []);
  const [refImageAssets, setRefImageAssets] = usePersistentFeatureState<UploadedAsset[]>(featureCode, 'refImageAssets', []);
  const [magicEraser, setMagicEraser] = usePersistentFeatureState(featureCode, 'magicEraser', true);
  const [sourcePreview, setSourcePreview] = useState<UploadedAsset | null>(null);
  const clearParameters = useClearFeatureParameters(featureCode);

  const buildQuotePayload = useCallback(() => {
    if (videoAssets.length === 0 || (!magicEraser && !prompt.trim())) return null;
    return { duration: 5, resolution: '720P', featureMultiplier: 1.3 };
  }, [videoAssets.length, magicEraser, prompt]);

  const buildInput = useCallback(
    () => ({
      prompt: prompt.trim(),
      videoAssetId: videoAssets[0]?.assetId,
      referenceImageAssetIds: refImageAssets.map((asset) => asset.assetId),
      magicEraser,
    }),
    [prompt, videoAssets, refImageAssets, magicEraser],
  );

  const gen = useGenerationForm({
    featureCode,
    defaultModelCode: 'soundview-erase',
    buildQuotePayload,
    buildInput,
  });

  const displayError = gen.error ? getAuthErrorMessage(new Error(gen.error), locale) : null;

  return (
    <FreeModeShell
      featureCode={featureCode}
      mode="video"
      preview={
        <VideoPreview
          image={sourcePreview?.previewUrl}
          task={gen.activeTask}
          loading={gen.generating}
          mediaType="video"
        />
      }
      withModel={false}
      actions={
        <GenerationFooter
          quote={gen.quote}
          quoting={gen.quoting}
          locale={locale}
          models={gen.models}
          modelCode={gen.modelCode}
          onModelChange={gen.setModelCode}
          modelsLoading={gen.modelsLoading}
          points={68}
          onGenerate={() => void gen.generate()}
          generating={gen.generating}
          disabled={
            !gen.canGenerate ||
            videoAssets.length === 0 ||
            (gen.modelCode === 'soundview-erase' ? !magicEraser : !prompt.trim())
          }
          onClear={() => {
            clearParameters();
            setSourcePreview(null);
            gen.reset();
          }}
          error={displayError}
        />
      }
    >
      <UploadField
        label="Upload popular videos"
        required
        purpose="video"
        assets={videoAssets}
        onAssetsChange={setVideoAssets}
        selectedAssetId={sourcePreview?.assetId}
        onAssetPreview={setSourcePreview}
      />
      <UploadField
        label="Upload Reference Image"
        multi
        purpose="reference"
        assets={refImageAssets}
        onAssetsChange={setRefImageAssets}
      />
      <ToggleField label="Magic Eraser" checked={magicEraser} onChange={setMagicEraser} />
      <TextAreaField
        label="Describe the core content, style, and selling points of the video."
        placeholder="Please enter"
        showClear
        value={prompt}
        onChange={setPrompt}
      />
      <SeedField />
      <ResolutionField name="fm-edit-video-resolution" />
    </FreeModeShell>
  );
}

export function FreeModeTextImagePage() {
  const featureCode = FEATURE_CODE;
  const { locale } = useI18n();
  const [prompt, setPrompt] = usePersistentFeatureState(featureCode, 'prompt', '');
  const [resolution, setResolution] = usePersistentFeatureState(featureCode, 'resolution', 'Standard');
  const [aspectRatio, setAspectRatio] = usePersistentFeatureState(featureCode, 'aspectRatio', '1:1');
  const [quantity, setQuantity] = usePersistentFeatureState(featureCode, 'quantity', 1);
  const clearParameters = useClearFeatureParameters(featureCode);

  const buildQuotePayload = useCallback(() => {
    if (!prompt.trim()) return null;
    return { resolution, aspectRatio, featureMultiplier: quantity };
  }, [prompt, resolution, aspectRatio, quantity]);

  const buildInput = useCallback(
    () => ({ prompt: prompt.trim(), resolution, aspectRatio, quantity }),
    [prompt, resolution, aspectRatio, quantity],
  );

  const gen = useGenerationForm({
    featureCode,
    defaultModelCode: 'gpt-image-2',
    buildQuotePayload,
    buildInput,
  });

  const handleClear = () => {
    clearParameters();
    gen.reset();
  };

  const displayError = gen.error ? getAuthErrorMessage(new Error(gen.error), locale) : null;

  return (
    <FreeModeShell
      featureCode={featureCode}
      mode="image"
      preview={
        <VideoPreview
          task={gen.activeTask}
          loading={gen.generating}
          mediaType="image"
          overlay={<GeneratedImageActions task={gen.activeTask} />}
        />
      }
      withModel={false}
      actions={
        <GenerationFooter
          quote={gen.quote}
          quoting={gen.quoting}
          locale={locale}
          models={gen.models}
          modelCode={gen.modelCode}
          onModelChange={gen.setModelCode}
          modelsLoading={gen.modelsLoading}
          onGenerate={() => void gen.generate()}
          generating={gen.generating}
          disabled={!gen.canGenerate || !prompt.trim()}
          onClear={handleClear}
          error={displayError}
        />
      }
    >
      <TextAreaField
        label="inspiration prompt"
        placeholder="Please enter"
        showClear
        value={prompt}
        onChange={setPrompt}
      />
      <AiRewritingQuantityRow quantity={quantity} onQuantityChange={setQuantity} />
      <ImageResolutionField
        name="fm-text-image-resolution"
        value={resolution}
        onChange={setResolution}
      />
      <AspectRatioField value={aspectRatio} onChange={setAspectRatio} />
    </FreeModeShell>
  );
}

export function FreeModeEditImagePage() {
  const featureCode = 'image_edit';
  const { locale } = useI18n();
  const [prompt, setPrompt] = usePersistentFeatureState(featureCode, 'prompt', '');
  const [imageAssets, setImageAssets] = usePersistentFeatureState<UploadedAsset[]>(featureCode, 'imageAssets', []);
  const [resolution, setResolution] = usePersistentFeatureState(featureCode, 'resolution', 'Standard');
  const [quantity, setQuantity] = usePersistentFeatureState(featureCode, 'quantity', 1);
  const clearParameters = useClearFeatureParameters(featureCode);

  useEffect(() => {
    if (imageAssets.length > 1) setImageAssets(imageAssets.slice(0, 1));
  }, [imageAssets, setImageAssets]);

  const buildQuotePayload = useCallback(() => {
    if (!prompt.trim() || imageAssets.length === 0) return null;
    return { resolution, featureMultiplier: quantity };
  }, [prompt, imageAssets.length, resolution, quantity]);

  const buildInput = useCallback(
    () => ({
      prompt: prompt.trim(),
      imageAssetId: imageAssets[0]?.assetId,
      resolution,
      quantity,
    }),
    [prompt, imageAssets, resolution, quantity],
  );

  const gen = useGenerationForm({
    featureCode,
    defaultModelCode: 'gpt-image-2',
    buildQuotePayload,
    buildInput,
  });

  const handleClear = () => {
    clearParameters();
    gen.reset();
  };

  const displayError = gen.error ? getAuthErrorMessage(new Error(gen.error), locale) : null;

  return (
    <FreeModeShell
      featureCode={featureCode}
      mode="image"
      preview={
        <VideoPreview
          task={gen.activeTask}
          loading={gen.generating}
          mediaType="image"
          overlay={
            <GeneratedImageActions
              task={gen.activeTask}
              onUseForEdit={setImageAssets}
            />
          }
        />
      }
      withModel={false}
      actions={
        <GenerationFooter
          quote={gen.quote}
          quoting={gen.quoting}
          locale={locale}
          models={gen.models}
          modelCode={gen.modelCode}
          onModelChange={gen.setModelCode}
          modelsLoading={gen.modelsLoading}
          onGenerate={() => void gen.generate()}
          generating={gen.generating}
          disabled={!gen.canGenerate || !prompt.trim() || imageAssets.length === 0}
          onClear={handleClear}
          error={displayError}
        />
      }
    >
      <UploadField
        label="Upload image"
        required
        hint="Only one image can be uploaded. Remove it before uploading another image."
        purpose="reference"
        assets={imageAssets}
        onAssetsChange={setImageAssets}
        maxAssets={1}
        accept="image/*"
      />
      <TextAreaField
        label="inspiration prompt"
        placeholder="Please enter"
        showClear
        value={prompt}
        onChange={setPrompt}
      />
      <AiRewritingQuantityRow quantity={quantity} onQuantityChange={setQuantity} />
      <ImageResolutionField
        name="fm-edit-image-resolution"
        value={resolution}
        onChange={setResolution}
      />
    </FreeModeShell>
  );
}

export function FreeModeImageFusionPage() {
  const featureCode = 'reference_image';
  const { locale } = useI18n();
  const [prompt, setPrompt] = usePersistentFeatureState(featureCode, 'prompt', '');
  const [imageAssets, setImageAssets] = usePersistentFeatureState<UploadedAsset[]>(featureCode, 'imageAssets', []);
  const [resolution, setResolution] = usePersistentFeatureState(featureCode, 'resolution', 'Standard');
  const [aspectRatio, setAspectRatio] = usePersistentFeatureState(featureCode, 'aspectRatio', '1:1');
  const [quantity, setQuantity] = usePersistentFeatureState(featureCode, 'quantity', 1);
  const [aiRewriting, setAiRewriting] = usePersistentFeatureState(
    featureCode,
    'aiRewriting',
    false,
  );
  const clearParameters = useClearFeatureParameters(featureCode);

  const buildQuotePayload = useCallback(() => {
    if (!prompt.trim() || imageAssets.length === 0) return null;
    return { resolution, aspectRatio, featureMultiplier: quantity };
  }, [prompt, imageAssets.length, resolution, aspectRatio, quantity]);

  const buildInput = useCallback(
    () => ({
      prompt: prompt.trim(),
      imageAssetIds: imageAssets.map((asset) => asset.assetId),
      resolution,
      aspectRatio,
      quantity,
      aiRewriting,
    }),
    [prompt, imageAssets, resolution, aspectRatio, quantity, aiRewriting],
  );

  const gen = useGenerationForm({
    featureCode,
    defaultModelCode: 'gpt-image-2',
    buildQuotePayload,
    buildInput,
  });

  const selectedModel = gen.models.find((model) => model.modelId === gen.modelCode);
  const imageLimit = selectedModel?.maxReferenceImages;
  const rewritingSupported = ['dashscope', 'volc'].includes(
    selectedModel?.provider ?? '',
  );

  useEffect(() => {
    if (imageLimit != null && imageAssets.length > imageLimit) {
      setImageAssets(imageAssets.slice(0, imageLimit));
    }
  }, [imageAssets, imageLimit, setImageAssets]);

  const handleClear = () => {
    clearParameters();
    gen.reset();
  };

  const displayError = gen.error ? getAuthErrorMessage(new Error(gen.error), locale) : null;

  return (
    <FreeModeShell
      featureCode={featureCode}
      mode="image"
      preview={
        <VideoPreview
          task={gen.activeTask}
          loading={gen.generating}
          mediaType="image"
          overlay={<GeneratedImageActions task={gen.activeTask} />}
        />
      }
      withModel={false}
      actions={
        <GenerationFooter
          quote={gen.quote}
          quoting={gen.quoting}
          locale={locale}
          models={gen.models}
          modelCode={gen.modelCode}
          onModelChange={gen.setModelCode}
          modelsLoading={gen.modelsLoading}
          onGenerate={() => void gen.generate()}
          generating={gen.generating}
          disabled={!gen.canGenerate || !prompt.trim() || imageAssets.length === 0}
          onClear={handleClear}
          error={displayError}
        />
      }
    >
      <UploadField
        label="Upload image"
        hint={
          imageLimit == null
            ? 'Loading model upload limit...'
            : `The current model supports up to ${imageLimit} reference images.`
        }
        multi
        purpose="reference"
        assets={imageAssets}
        onAssetsChange={setImageAssets}
        maxAssets={imageLimit}
        accept="image/*"
      />
      <TextAreaField
        label="inspiration prompt"
        placeholder="Please enter"
        showClear
        value={prompt}
        onChange={setPrompt}
      />
      <AiRewritingQuantityRow
        quantity={quantity}
        onQuantityChange={setQuantity}
        rewriting={rewritingSupported ? aiRewriting : false}
        onRewritingChange={setAiRewriting}
        rewritingDisabled={!selectedModel || !rewritingSupported}
      />
      <ImageResolutionField
        name="fm-image-fusion-resolution"
        value={resolution}
        onChange={setResolution}
      />
      <AspectRatioField value={aspectRatio} onChange={setAspectRatio} />
    </FreeModeShell>
  );
}

export const TextToVideoPage = FreeModeTextVideoPage;
export const ImageToVideoPage = FreeModeImageVideoPage;
export const ReferenceVideoPage = FreeModeReferenceVideoPage;
export const VideoEditPage = FreeModeEditVideosPage;
export const TextToImagePage = FreeModeTextImagePage;
export const ImageEditPage = FreeModeEditImagePage;
export const ImageFusionPage = FreeModeImageFusionPage;
export const ImageBlendPage = FreeModeImageFusionPage;
