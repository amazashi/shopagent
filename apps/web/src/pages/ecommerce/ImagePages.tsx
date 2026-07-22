import { useCallback, useMemo, useState } from 'react';
import {
  AspectRatioField,
  SelectField,
  TextAreaField,
  ToggleField,
  UploadField,
  VideoPreview,
} from '../../components/ecommerce/EcommerceFormFields';
import { EcommerceImageShell } from '../../components/ecommerce/EcommerceImageShell';
import {
  getDefaultImageTypeLabels,
  getImageTypeInstructions,
  ImageTypeField,
} from '../../components/ecommerce/EcommerceListingFormFields';
import { GenerationFooter } from '@/features/generation/GenerationFooter';
import { getAuthErrorMessage } from '@/features/auth/AuthProvider';
import { useGenerationForm } from '@/hooks/useGenerationForm';
import type { UploadedAsset } from '@/hooks/useFileUpload';
import {
  useClearFeatureParameters,
  usePersistentFeatureState,
} from '@/hooks/useFeatureParameters';
import { useI18n } from '../../i18n/context';

const FEATURE_CODE = 'image_set';

export function ListingImagesPage() {
  const { locale } = useI18n();
  const zh = locale === 'zh';
  const [prompt, setPrompt] = usePersistentFeatureState(FEATURE_CODE, 'prompt', '');
  const [aspectRatio, setAspectRatio] = usePersistentFeatureState(FEATURE_CODE, 'aspectRatio', '1:1');
  const [productAssets, setProductAssets] = usePersistentFeatureState<UploadedAsset[]>(FEATURE_CODE, 'productAssets', []);
  const [modelAssets, setModelAssets] = usePersistentFeatureState<UploadedAsset[]>(FEATURE_CODE, 'modelAssets', []);
  const [nsfw, setNsfw] = usePersistentFeatureState(FEATURE_CODE, 'nsfw', false);
  const [region, setRegion] = usePersistentFeatureState(FEATURE_CODE, 'region', 'United States');
  const [language, setLanguage] = usePersistentFeatureState(FEATURE_CODE, 'language', 'English');
  const [platform, setPlatform] = usePersistentFeatureState(FEATURE_CODE, 'platform', 'Amazon');
  const [visualStyle, setVisualStyle] = usePersistentFeatureState(FEATURE_CODE, 'visualStyle', 'Hyper-realistic Photography');
  const [imageTypes, setImageTypes] = usePersistentFeatureState<string[]>(FEATURE_CODE, 'imageTypes', getDefaultImageTypeLabels);
  const [previewImage, setPreviewImage] = useState<string | undefined>();
  const [resultUrls, setResultUrls] = useState<string[]>([]);
  const clearParameters = useClearFeatureParameters(FEATURE_CODE);

  const buildQuotePayload = useCallback(() => {
    if (!prompt.trim() || productAssets.length === 0 || imageTypes.length === 0) return null;
    return {
      featureCode: FEATURE_CODE,
      resolution: 'Standard',
      aspectRatio,
      featureMultiplier: Math.max(1, imageTypes.length),
      nsfw,
      input: { imageTypes },
    };
  }, [prompt, productAssets.length, imageTypes, aspectRatio, nsfw]);

  const buildInput = useCallback(
    () => ({
      prompt: prompt.trim(),
      aspectRatio,
      productAssetIds: productAssets.map((asset) => asset.assetId).slice(0, 8),
      modelAssetIds: modelAssets.map((asset) => asset.assetId).slice(0, 4),
      characterAssetIds: modelAssets.map((asset) => asset.assetId).slice(0, 4),
      imageTypes,
      imageTypeInstructions: getImageTypeInstructions(imageTypes),
      region,
      targetMarket: region,
      language,
      targetLanguage: language,
      platform,
      targetPlatform: platform,
      visualStyle,
      nsfw,
    }),
    [
      prompt,
      aspectRatio,
      productAssets,
      modelAssets,
      imageTypes,
      region,
      language,
      platform,
      visualStyle,
      nsfw,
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
    featureCode: FEATURE_CODE,
    defaultModelCode: 'gpt-image-2',
    buildQuotePayload,
    buildInput,
    onSuccess: (task) => {
      if (task.status === 'succeeded') {
        const out = task.output;
        const urls = out?.imageUrls?.length
          ? out.imageUrls
          : out?.previewUrl
            ? [out.previewUrl]
            : [];
        if (urls[0]) setPreviewImage(urls[0]);
        setResultUrls(urls);
      }
    },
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
        onGenerate={() => void generate()}
        generating={generating}
        disabled={
          !canGenerate || !prompt.trim() || productAssets.length === 0 || imageTypes.length === 0
        }
        onClear={() => {
          clearParameters();
          setPreviewImage(undefined);
          setResultUrls([]);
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
      imageTypes.length,
      clearParameters,
      reset,
      displayError,
    ],
  );

  return (
    <EcommerceImageShell
      featureCode={FEATURE_CODE}
      preview={
        <div>
          <VideoPreview
            image={previewImage}
            task={activeTask}
            loading={generating}
            mediaType="image"
            placeholder={zh ? '等待生成' : 'Waiting for generation'}
          />
          {resultUrls.length > 1 && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(2, 1fr)',
                gap: 8,
                marginTop: 10,
              }}
            >
              {resultUrls.slice(0, 14).map((url) => (
                <button
                  key={url}
                  type="button"
                  onClick={() => setPreviewImage(url)}
                  style={{
                    border: previewImage === url ? '2px solid #f59e0b' : '1px solid #333',
                    borderRadius: 8,
                    overflow: 'hidden',
                    padding: 0,
                    background: 'transparent',
                    cursor: 'pointer',
                  }}
                >
                  <img
                    src={url}
                    alt=""
                    style={{ width: '100%', display: 'block', aspectRatio: '1' }}
                  />
                </button>
              ))}
            </div>
          )}
        </div>
      }
      actions={footer}
    >
      <UploadField
        label={zh ? '上传产品图' : 'Upload the product image'}
        required
        multi
        purpose="product"
        assets={productAssets}
        onAssetsChange={setProductAssets}
        hint={zh ? '最多 8 张 PNG/JPG' : 'Supports up to 8 PNG or JPG images'}
      />
      <UploadField
        label={zh ? '上传模特/角色图（可选）' : 'Upload model image'}
        purpose="reference"
        assets={modelAssets}
        onAssetsChange={setModelAssets}
        hint={zh ? '最多 4 张角色参考' : 'Supports up to 4 PNG or JPG character images'}
      />
      <TextAreaField
        label={zh ? '卖点与要求' : 'Selling Points & Requirements'}
        required
        placeholder={
          zh
            ? '产品名、卖点、目标人群、使用场景等'
            : 'For better accuracy, include the product name, key benefits, target audience, desired use cases, and specific specs.'
        }
        showClear
        value={prompt}
        onChange={setPrompt}
      />
      <ToggleField label="NSFW" checked={nsfw} onChange={setNsfw} />
      <ImageTypeField selectedLabels={imageTypes} onChange={setImageTypes} />
      <div className="ws-ev-select-row">
        <SelectField
          label={zh ? '投放地区' : 'Target Market'}
          options={['United States', 'Global', 'Europe', 'Southeast Asia']}
          value={region}
          onChange={setRegion}
        />
        <SelectField
          label={zh ? '语言' : 'Target Language'}
          options={['English', 'Chinese (cn)', 'Japanese (ja)']}
          value={language}
          onChange={setLanguage}
        />
      </div>
      <div className="ws-ev-select-row">
        <SelectField
          label={zh ? '目标平台' : 'Target Platforms'}
          options={['Amazon', 'TikTok Shop', 'Shopee', 'Independent Site']}
          value={platform}
          onChange={setPlatform}
        />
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
      </div>
      <AspectRatioField value={aspectRatio} onChange={setAspectRatio} />
    </EcommerceImageShell>
  );
}

export function TryOnPage() {
  const featureCode = 'try_on';
  const { locale } = useI18n();
  const zh = locale === 'zh';
  const [requirements, setRequirements] = usePersistentFeatureState(featureCode, 'requirements',
    'Have the character wear the top from Image 1, the shorts from Image 2, and the necklace from Image 3.',
  );
  const [clothingAssets, setClothingAssets] = usePersistentFeatureState<UploadedAsset[]>(featureCode, 'clothingAssets', []);
  const [accessoryAssets, setAccessoryAssets] = usePersistentFeatureState<UploadedAsset[]>(featureCode, 'accessoryAssets', []);
  const [backgroundAssets, setBackgroundAssets] = usePersistentFeatureState<UploadedAsset[]>(featureCode, 'backgroundAssets', []);
  const [modelAssets, setModelAssets] = usePersistentFeatureState<UploadedAsset[]>(featureCode, 'modelAssets', []);
  const [nsfw, setNsfw] = usePersistentFeatureState(featureCode, 'nsfw', false);
  const [backgroundEnv, setBackgroundEnv] = usePersistentFeatureState(featureCode, 'backgroundEnv', '');
  const [pose, setPose] = usePersistentFeatureState(featureCode, 'pose', '');
  const [aspectRatio, setAspectRatio] = usePersistentFeatureState(featureCode, 'aspectRatio', '3:4');
  const [previewImage, setPreviewImage] = useState<string | undefined>();
  const clearParameters = useClearFeatureParameters(featureCode);
  const effectiveModelAssets = useMemo(() => modelAssets.slice(0, 1), [modelAssets]);
  const outfitAssetCount = clothingAssets.length + accessoryAssets.length;
  const clothingAssetLimit = Math.max(0, 8 - Math.max(1, accessoryAssets.length));
  const accessoryAssetLimit = Math.max(0, 8 - Math.max(1, clothingAssets.length));

  const buildQuotePayload = useCallback(() => {
    if (
      effectiveModelAssets.length !== 1 ||
      clothingAssets.length === 0 ||
      accessoryAssets.length === 0 ||
      outfitAssetCount > 8
    ) {
      return null;
    }
    return {
      featureCode: 'try_on',
      resolution: 'Standard',
      aspectRatio,
      featureMultiplier: Math.max(1, clothingAssets.length),
      nsfw,
    };
  }, [
    effectiveModelAssets.length,
    clothingAssets.length,
    accessoryAssets.length,
    outfitAssetCount,
    aspectRatio,
    nsfw,
  ]);

  const buildInput = useCallback(
    () => ({
      requirements: requirements.trim(),
      prompt: requirements.trim(),
      clothingAssetIds: clothingAssets.map((a) => a.assetId).slice(0, 10),
      accessoryAssetIds: accessoryAssets.map((a) => a.assetId).slice(0, 10),
      backgroundAssetIds: backgroundAssets.map((a) => a.assetId).slice(0, 1),
      backgroundAssetId: backgroundAssets[0]?.assetId,
      modelAssetIds: effectiveModelAssets.map((a) => a.assetId),
      characterAssetIds: effectiveModelAssets.map((a) => a.assetId),
      backgroundEnv:
        backgroundAssets.length === 0 && backgroundEnv ? backgroundEnv : undefined,
      pose: pose || undefined,
      aspectRatio,
      nsfw,
    }),
    [
      requirements,
      clothingAssets,
      accessoryAssets,
      backgroundAssets,
      effectiveModelAssets,
      backgroundEnv,
      pose,
      aspectRatio,
      nsfw,
    ],
  );

  const gen = useGenerationForm({
    featureCode,
    defaultModelCode: 'gpt-image-2',
    buildQuotePayload,
    buildInput,
    onSuccess: (task) => {
      if (task.status === 'succeeded') {
        const out = task.output;
        setPreviewImage(out?.previewUrl || task.output?.previewUrl);
      }
    },
  });

  const selectedModel = gen.models.find((model) => model.modelId === gen.modelCode);
  const totalReferenceImages =
    effectiveModelAssets.length +
    clothingAssets.length +
    accessoryAssets.length +
    backgroundAssets.length;
  const providerReferenceLimit = selectedModel?.maxReferenceImages;
  const referenceLimitError =
    providerReferenceLimit != null && totalReferenceImages > providerReferenceLimit
      ? zh
        ? `当前模型合计最多支持 ${providerReferenceLimit} 张参考图片`
        : `The current model supports up to ${providerReferenceLimit} reference images in total.`
      : null;
  const outfitLimitError =
    outfitAssetCount > 8
      ? zh
        ? '服装图和配饰图合计最多上传 8 张'
        : 'Upload no more than 8 clothing and accessory images in total.'
      : null;
  const displayError =
    outfitLimitError ||
    referenceLimitError ||
    (gen.error ? getAuthErrorMessage(new Error(gen.error), locale) : null);

  return (
    <EcommerceImageShell
      featureCode={featureCode}
      preview={
        <VideoPreview
          image={previewImage}
          task={gen.activeTask}
          loading={gen.generating}
          mediaType="image"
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
          onGenerate={() => void gen.generate()}
          generating={gen.generating}
          disabled={
            !gen.canGenerate ||
            effectiveModelAssets.length !== 1 ||
            clothingAssets.length === 0 ||
            accessoryAssets.length === 0 ||
            outfitAssetCount > 8 ||
            Boolean(referenceLimitError)
          }
          onClear={() => {
            clearParameters();
            setPreviewImage(undefined);
            gen.reset();
          }}
          error={displayError}
        />
      }
    >
      <UploadField
        label={zh ? '上传服装图' : 'Upload Clothing Image'}
        multi
        required
        purpose="product"
        assets={clothingAssets}
        onAssetsChange={setClothingAssets}
        hintBeforeUpload
        hint={
          zh
            ? '至少 1 张；与配饰图合计最多 8 张'
            : 'At least 1 image; clothing and accessories support 8 images in total'
        }
        maxAssets={clothingAssetLimit}
        accept="image/*"
      />
      <UploadField
        label={zh ? '上传配饰图' : 'Upload Accessory Image'}
        multi
        required
        purpose="product"
        assets={accessoryAssets}
        onAssetsChange={setAccessoryAssets}
        hintBeforeUpload
        hint={
          zh
            ? '至少 1 张；与服装图合计最多 8 张'
            : 'At least 1 image; clothing and accessories support 8 images in total'
        }
        maxAssets={accessoryAssetLimit}
        accept="image/*"
      />
      <UploadField
        label={zh ? '上传背景图' : 'Upload Background Image'}
        purpose="reference"
        assets={backgroundAssets}
        onAssetsChange={(assets) => {
          setBackgroundAssets(assets);
          if (assets.length > 0) setBackgroundEnv('');
        }}
        hintBeforeUpload
        hint={zh ? '仅支持 1 张 PNG/JPG 背景图' : 'Upload 1 PNG or JPG image only'}
        maxAssets={1}
        accept="image/*"
      />
      <UploadField
        label={zh ? '上传模特/角色图' : 'Upload Model Photo'}
        required
        purpose="reference"
        assets={effectiveModelAssets}
        onAssetsChange={setModelAssets}
        hintBeforeUpload
        hint={
          zh
            ? '仅支持 1 张 PNG/JPG 模特图'
            : 'Upload exactly 1 PNG or JPG model image'
        }
        maxAssets={1}
        accept="image/*"
      />
      <TextAreaField
        label={zh ? '试衣要求' : 'Fitting Room Requirements'}
        showClear
        value={requirements}
        onChange={setRequirements}
        placeholder={
          zh
            ? '说明谁穿哪件、姿势、场景等'
            : 'Describe outfit mapping, pose, scene, etc.'
        }
      />
      <ToggleField label="NSFW" checked={nsfw} onChange={setNsfw} />
      <div className="ws-ev-select-row">
        <SelectField
          label={zh ? '背景环境' : 'Background Environment'}
          options={[
            '',
            'Keep Original',
            'Studio',
            'Solid Color Background',
            'Outdoor',
            'Indoor',
            'Street',
            'Office',
            'Living Room',
            'Runway',
          ]}
          value={backgroundAssets.length > 0 ? '' : backgroundEnv}
          onChange={setBackgroundEnv}
          disabled={backgroundAssets.length > 0}
        />
        <SelectField
          label={zh ? '角色姿势' : 'Character Pose'}
          options={[
            '',
            'Keep Original',
            'Standing',
            'Walking',
            'Sitting',
            'Dynamic',
            'Front View',
            'Side View',
          ]}
          value={pose}
          onChange={setPose}
        />
      </div>
      <AspectRatioField value={aspectRatio} onChange={setAspectRatio} />
    </EcommerceImageShell>
  );
}
