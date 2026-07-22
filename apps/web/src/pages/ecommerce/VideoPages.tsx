import { useCallback, useMemo, useState } from 'react';
import { EcommerceHubView } from '../../components/ecommerce/EcommerceHubView';
import {
  AspectRatioField,
  DurationField,
  EcommerceVideoShell,
  ModelPhotoField,
  ResolutionField,
  SelectField,
  TextAreaField,
  ToggleField,
  UploadField,
  VideoPreview,
} from '../../components/ecommerce/EcommerceFormFields';
import { GenerationFooter } from '@/features/generation/GenerationFooter';
import { getAuthErrorMessage } from '@/features/auth/AuthProvider';
import { useGenerationForm } from '@/hooks/useGenerationForm';
import type { UploadedAsset } from '@/hooks/useFileUpload';
import {
  useClearFeatureParameters,
  usePersistentFeatureState,
} from '@/hooks/useFeatureParameters';
import { useI18n } from '../../i18n/context';

const languageCode = (value: string) => value.match(/\(([^)]+)\)/)?.[1] ?? value;
const TRANSLATION_LANGUAGES = [
  'Chinese (cn)',
  'English (en)',
  'Japanese (ja)',
  'Korean (ko)',
  'Russian (ru)',
  'German (de)',
  'French (fr)',
  'Arabic (ar)',
  'Spanish (es)',
  'Italian (it)',
  'Portuguese (pt)',
  'Malay (ms)',
  'Thai (th)',
] as const;

export function EcommerceVideoHubPage() {
  return <EcommerceHubView />;
}

export function ViralCopyPage() {
  const featureCode = 'viral_copy';
  const { locale } = useI18n();
  const [prompt, setPrompt] = usePersistentFeatureState(featureCode, 'prompt', '');
  const [videoAssets, setVideoAssets] = usePersistentFeatureState<UploadedAsset[]>(featureCode, 'videoAssets', []);
  const [sourcePreview, setSourcePreview] = useState<UploadedAsset | null>(null);
  const [productAssets, setProductAssets] = usePersistentFeatureState<UploadedAsset[]>(featureCode, 'productAssets', []);
  const [modelAssets, setModelAssets] = usePersistentFeatureState<UploadedAsset[]>(featureCode, 'modelAssets', []);
  const [nsfw, setNsfw] = usePersistentFeatureState(featureCode, 'nsfw', false);
  const [region, setRegion] = usePersistentFeatureState(featureCode, 'region', 'United States');
  const [language, setLanguage] = usePersistentFeatureState(featureCode, 'language', 'English');
  const [aspectRatio, setAspectRatio] = usePersistentFeatureState(featureCode, 'aspectRatio', '9:16');
  const [resolution, setResolution] = usePersistentFeatureState(featureCode, 'resolution', '720P');
  const clearParameters = useClearFeatureParameters(featureCode);

  const buildQuotePayload = useCallback(() => {
    if (!prompt.trim() || videoAssets.length === 0 || productAssets.length === 0) return null;
    return {
      duration: 30,
      resolution,
      featureMultiplier: 1.5,
      nsfw,
    };
  }, [prompt, videoAssets.length, productAssets.length, resolution, nsfw]);

  const buildInput = useCallback(
    () => ({
      // Upload-only source video (web scrape deferred)
      prompt: prompt.trim(),
      productPrompt: prompt.trim(),
      videoAssetId: videoAssets[0]?.assetId,
      productAssetIds: productAssets.map((a) => a.assetId).slice(0, 10),
      characterAssetIds: modelAssets.map((a) => a.assetId).slice(0, 10),
      modelAssetIds: modelAssets.map((a) => a.assetId).slice(0, 10),
      region,
      targetMarket: region,
      language,
      targetLanguage: language,
      nsfw,
      aspectRatio,
      resolution,
    }),
    [prompt, videoAssets, productAssets, modelAssets, region, language, nsfw, aspectRatio, resolution],
  );

  const gen = useGenerationForm({
    featureCode,
    defaultModelCode: 'wan2.7-t2v',
    buildQuotePayload,
    buildInput,
  });

  const displayError = gen.error ? getAuthErrorMessage(new Error(gen.error), locale) : null;
  const zh = locale === 'zh';

  return (
    <EcommerceVideoShell
      featureCode={featureCode}
      preview={
        <VideoPreview
          image={sourcePreview?.previewUrl}
          task={gen.activeTask}
          loading={gen.generating}
          mediaType="video"
          placeholder={zh ? '等待生成' : 'Waiting for generation'}
        />
      }
      actions={
        <GenerationFooter
          quote={gen.quote}
          quoting={gen.quoting}
          locale={locale}
          models={gen.models}
          modelCode={gen.modelCode}
          onModelChange={gen.setModelCode}
          modelsLoading={gen.modelsLoading}
          points={gen.quote?.credits ?? 68}
          onGenerate={() => void gen.generate()}
          generating={gen.generating}
          disabled={
            !gen.canGenerate ||
            !prompt.trim() ||
            videoAssets.length === 0 ||
            productAssets.length === 0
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
        label={zh ? '上传爆款原视频' : 'Upload Viral Video'}
        required
        purpose="video"
        assets={videoAssets}
        onAssetsChange={setVideoAssets}
        selectedAssetId={sourcePreview?.assetId}
        onAssetPreview={setSourcePreview}
        hint={
          zh
            ? '目前仅支持本地上传 MP4（网页抓取暂未开放）'
            : 'Upload MP4 only for now (web page scrape not enabled yet)'
        }
      />
      <UploadField
        label={zh ? '上传产品图' : 'Upload Product Photos'}
        required
        multi
        purpose="product"
        assets={productAssets}
        onAssetsChange={setProductAssets}
        hint={zh ? '最多 10 张 PNG/JPG' : 'Up to 10 PNG or JPG images'}
      />
      <UploadField
        label={zh ? '上传角色/模特图（可选）' : 'Upload Model Photo (optional)'}
        multi
        purpose="reference"
        assets={modelAssets}
        onAssetsChange={setModelAssets}
        hint={zh ? '最多 10 张；可不传，将由模型生成角色设定' : 'Up to 10 images; optional'}
      />
      <TextAreaField
        label={zh ? '产品卖点与要求' : 'Key Selling Points'}
        required
        placeholder={
          zh
            ? '填写产品名、卖点、目标人群等（必填）'
            : 'Enter core features, benefits, or key content for the viral video.'
        }
        showClear
        value={prompt}
        onChange={setPrompt}
      />
      <ToggleField label="NSFW" checked={nsfw} onChange={setNsfw} />
      <div className="ws-ev-select-row">
        <SelectField
          label={zh ? '投放地区' : 'Target market'}
          options={['United States', 'Global', 'Europe', 'Southeast Asia']}
          value={region}
          onChange={setRegion}
        />
        <SelectField
          label={zh ? '投放语言' : 'Target Language'}
          options={['English', 'Chinese (cn)', 'Japanese (ja)']}
          value={language}
          onChange={setLanguage}
        />
      </div>
      <AspectRatioField value={aspectRatio} onChange={setAspectRatio} />
      <ResolutionField name="fission-resolution" value={resolution} onChange={setResolution} />
    </EcommerceVideoShell>
  );
}

export function ViralTranslatePage() {
  const featureCode = 'translate';
  const { locale } = useI18n();
  const [videoAssets, setVideoAssets] = usePersistentFeatureState<UploadedAsset[]>(featureCode, 'videoAssets', []);
  const [sourcePreview, setSourcePreview] = useState<UploadedAsset | null>(null);
  const [lipSync, setLipSync] = usePersistentFeatureState(featureCode, 'lipSync', true);
  const [sourceLanguage, setSourceLanguage] = usePersistentFeatureState(featureCode, 'sourceLanguage', 'Chinese (cn)');
  const [targetLanguage, setTargetLanguage] = usePersistentFeatureState(featureCode, 'targetLanguage', 'English (en)');
  const clearParameters = useClearFeatureParameters(featureCode);

  const buildQuotePayload = useCallback(() => {
    if (videoAssets.length === 0) return null;
    return { duration: 60, resolution: '1080P', featureMultiplier: 1 };
  }, [videoAssets.length]);

  const buildInput = useCallback(
    () => ({
      videoAssetId: videoAssets[0]?.assetId,
      lipSync,
      sourceLanguage: languageCode(sourceLanguage),
      targetLanguage: languageCode(targetLanguage),
    }),
    [videoAssets, lipSync, sourceLanguage, targetLanguage],
  );

  const gen = useGenerationForm({
    featureCode,
    defaultModelCode: 'soundview-translate',
    buildQuotePayload,
    buildInput,
  });

  const displayError = gen.error ? getAuthErrorMessage(new Error(gen.error), locale) : null;

  return (
    <EcommerceVideoShell
      featureCode={featureCode}
      preview={
        <VideoPreview
          image={sourcePreview?.previewUrl}
          task={gen.activeTask}
          loading={gen.generating}
          mediaType="video"
        />
      }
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
          disabled={!gen.canGenerate || videoAssets.length === 0}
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
        label="Upload Viral Video"
        required
        purpose="video"
        assets={videoAssets}
        onAssetsChange={setVideoAssets}
        selectedAssetId={sourcePreview?.assetId}
        onAssetPreview={setSourcePreview}
        hint="Supports MP4, MOV, M4V files up to 1024 MB, max duration 10 mins"
      />
      <ToggleField label="Lip Sync" checked={lipSync} onChange={setLipSync} />
      <div className="ws-ev-select-row">
        <SelectField
          label="Source Language"
          options={[...TRANSLATION_LANGUAGES]}
          value={sourceLanguage}
          onChange={setSourceLanguage}
        />
        <SelectField
          label="Target Language"
          options={[...TRANSLATION_LANGUAGES]}
          value={targetLanguage}
          onChange={setTargetLanguage}
        />
      </div>
    </EcommerceVideoShell>
  );
}

export function ViralCreatePage() {
  const featureCode = 'viral_create';
  const { locale } = useI18n();
  const zh = locale === 'zh';
  const [prompt, setPrompt] = usePersistentFeatureState(featureCode, 'prompt', '');
  const [productAssets, setProductAssets] = usePersistentFeatureState<UploadedAsset[]>(featureCode, 'productAssets', []);
  const [modelAssets, setModelAssets] = usePersistentFeatureState<UploadedAsset[]>(featureCode, 'modelAssets', []);
  const [disableCharacter, setDisableCharacter] = usePersistentFeatureState(featureCode, 'disableCharacter', false);
  const [hasBgm, setHasBgm] = usePersistentFeatureState(featureCode, 'hasBgm', true);
  const [nsfw, setNsfw] = usePersistentFeatureState(featureCode, 'nsfw', false);
  const [region, setRegion] = usePersistentFeatureState(featureCode, 'region', 'United States');
  const [language, setLanguage] = usePersistentFeatureState(featureCode, 'language', 'English');
  const [visualStyle, setVisualStyle] = usePersistentFeatureState(featureCode, 'visualStyle', 'Hyper-realistic Photography');
  const [videoType, setVideoType] = usePersistentFeatureState(featureCode, 'videoType', 'UGC Recommendation');
  const [duration, setDuration] = usePersistentFeatureState(featureCode, 'duration', 20);
  const [aspectRatio, setAspectRatio] = usePersistentFeatureState(featureCode, 'aspectRatio', '9:16');
  const [resolution, setResolution] = usePersistentFeatureState(featureCode, 'resolution', '720P');
  const clearParameters = useClearFeatureParameters(featureCode);

  const buildQuotePayload = useCallback(() => {
    if (!prompt.trim() || productAssets.length === 0) return null;
    return {
      featureCode,
      duration,
      resolution,
      featureMultiplier: 1.5,
      nsfw,
    };
  }, [prompt, productAssets.length, duration, resolution, nsfw]);

  const buildInput = useCallback(
    () => ({
      prompt: prompt.trim(),
      productPrompt: prompt.trim(),
      productAssetIds: productAssets.map((asset) => asset.assetId).slice(0, 10),
      characterAssetIds: disableCharacter
        ? []
        : modelAssets.map((asset) => asset.assetId).slice(0, 10),
      modelAssetIds: disableCharacter
        ? []
        : modelAssets.map((asset) => asset.assetId).slice(0, 10),
      disableCharacters: disableCharacter,
      hasBgm,
      nsfw,
      region,
      targetMarket: region,
      language,
      targetLanguage: language,
      visualStyle,
      videoType,
      duration,
      targetDurationSec: duration,
      aspectRatio,
      resolution,
    }),
    [
      prompt,
      productAssets,
      modelAssets,
      disableCharacter,
      hasBgm,
      nsfw,
      region,
      language,
      visualStyle,
      videoType,
      duration,
      aspectRatio,
      resolution,
    ],
  );

  const {
    models,
    modelsLoading,
    modelCode,
    setModelCode,
    quote,
    quoting,
    generate,
    generating,
    activeTask,
    error,
    canGenerate,
    reset,
  } = useGenerationForm({
    featureCode: 'viral_create',
    defaultModelCode: 'wan2.7-t2v',
    buildQuotePayload,
    buildInput,
  });

  const displayError = error ? getAuthErrorMessage(new Error(error), locale) : null;

  const footer = useMemo(
    () => (
      <GenerationFooter
        quote={quote}
        quoting={quoting}
        locale={locale}
        models={models}
        modelCode={modelCode}
        onModelChange={setModelCode}
        modelsLoading={modelsLoading}
        points={quote?.credits ?? 68}
        onGenerate={() => void generate()}
        generating={generating}
        disabled={!canGenerate || !prompt.trim() || productAssets.length === 0}
        onClear={() => {
          clearParameters();
          reset();
        }}
        error={displayError}
      />
    ),
    [
      quote,
      quoting,
      locale,
      models,
      modelCode,
      setModelCode,
      modelsLoading,
      generate,
      generating,
      canGenerate,
      prompt,
      productAssets.length,
      clearParameters,
      reset,
      displayError,
    ],
  );

  return (
    <EcommerceVideoShell
      featureCode={featureCode}
      preview={
        <VideoPreview
          task={activeTask}
          loading={generating}
          mediaType="video"
          placeholder={zh ? '等待生成' : 'Waiting for generation'}
        />
      }
      actions={footer}
    >
      <UploadField
        label={zh ? '上传产品图' : 'Upload Product Photos'}
        required
        multi
        purpose="product"
        assets={productAssets}
        onAssetsChange={setProductAssets}
        hint={zh ? '最多 10 张 PNG/JPG（必填）' : 'Supports up to 10 PNG or JPG images'}
      />
      <ModelPhotoField
        assets={modelAssets}
        onAssetsChange={setModelAssets}
        disableCharacter={disableCharacter}
        onDisableCharacterChange={setDisableCharacter}
        hint={
          zh
            ? '可选；关闭角色后将不做人物出镜'
            : 'Optional; enable Disable Character for product-only videos'
        }
      />
      <TextAreaField
        label={zh ? '产品卖点与要求' : 'Key Selling Points'}
        required
        placeholder={
          zh
            ? '描述卖点、目标用户、使用场景等'
            : 'Describe key features, target buyers, and usage scenarios.'
        }
        showClear
        value={prompt}
        onChange={setPrompt}
      />
      <div className="ws-ev-toggle-row">
        <ToggleField label="BGM" checked={hasBgm} onChange={setHasBgm} />
        <ToggleField label="NSFW" checked={nsfw} onChange={setNsfw} />
      </div>
      <div className="ws-ev-select-row">
        <SelectField
          label={zh ? '投放地区' : 'Target Market'}
          options={['United States', 'Global', 'Europe', 'Southeast Asia']}
          value={region}
          onChange={setRegion}
        />
        <SelectField
          label={zh ? '投放语言' : 'Target Language'}
          options={['English', 'Chinese (cn)', 'Japanese (ja)']}
          value={language}
          onChange={setLanguage}
        />
      </div>
      <div className="ws-ev-select-row">
        <SelectField
          label={zh ? '视觉风格' : 'Visual Style'}
          options={[
            'Hyper-realistic Photography',
            'Minimalist',
            'High-end Luxury',
            'Tech & Futuristic',
          ]}
          value={visualStyle}
          onChange={setVisualStyle}
        />
        <SelectField
          label={zh ? '视频类型' : 'Video Style'}
          options={['UGC Recommendation', 'Product Showcase', 'Storytelling', 'Tutorial']}
          value={videoType}
          onChange={setVideoType}
        />
      </div>
      <DurationField value={duration} onChange={setDuration} />
      <AspectRatioField value={aspectRatio} onChange={setAspectRatio} />
      <ResolutionField name="generate-resolution" value={resolution} onChange={setResolution} />
    </EcommerceVideoShell>
  );
}
