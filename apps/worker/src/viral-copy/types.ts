/**
 * Viral copy multi-step codes (upload-only source video; no web scrape in v1).
 * Order is fixed for M1 skeleton; later steps will call real providers.
 */
export const VIRAL_COPY_STEPS = [
  { stepCode: 'validate_input', label: '校验素材与参数' },
  { stepCode: 'omni_analyze', label: '原片理解 (Qwen Omni)' },
  { stepCode: 'character_branch', label: '角色资产分支' },
  { stepCode: 'product_ref_image', label: '产品设定图' },
  { stepCode: 'script_rewrite', label: '脚本重写 (Qwen A)' },
  { stepCode: 'storyboard_loop', label: '分镜图与分镜视频循环' },
  { stepCode: 'concat_publish', label: '拼接成片并发布' },
] as const;

export type ViralCopyStepCode = (typeof VIRAL_COPY_STEPS)[number]['stepCode'];

export type ViralCopyContext = {
  version: 1;
  seed: number;
  sourceVideoAssetId?: string;
  productAssetIds: string[];
  characterAssetIds: string[];
  userPrompt: string;
  region: string;
  language: string;
  nsfw: boolean;
  resolution?: string;
  aspectRatio?: string;
  /** Filled by omni_analyze (real Qwen Omni or mock) */
  analysis?: {
    mock?: boolean;
    overallIntro?: string;
    hasCharacters?: boolean;
    charactersDescription?: string;
    productDescription?: string;
    storyboardScript?: string;
    rawText?: string;
    model?: string;
    usage?: Record<string, unknown>;
    sourceKind?: string;
    [key: string]: unknown;
  };
  script?: {
    globalIntro?: string;
    groups?: Array<{
      index: number;
      script: string;
      durationSec: number;
      isBridge: boolean;
      tableMarkdown?: string;
    }>;
    model?: string;
    mock?: boolean;
    rawText?: string;
  };
  characterPlan?: {
    count: number;
    prompts: string[];
    names?: string[];
    model?: string;
    mock?: boolean;
  };
  /** Product sheet (附录 E) */
  productSheetAssetId?: string;
  productSheetUrl?: string;
  productSheetMock?: boolean;
  /** Character sheets (附录 C prompts + F/D image) */
  characterSheetAssetIds?: string[];
  characterSheetUrls?: string[];
  characterSheetMock?: boolean;
  /** Storyboard frames per script group (附录 G) */
  storyboardImageAssetIds?: string[];
  storyboardImageUrls?: string[];
  storyboardImageMock?: boolean;
  /** Per-group video clips */
  clipAssetIds?: string[];
  clipUrls?: string[];
  clipMock?: boolean;
  /** Last-frame bridge images used as next-group i2v first_frame (group index i → frame after clip i) */
  bridgeFrameAssetIds?: string[];
  bridgeFrameUrls?: string[];
  bridgeFrameCount?: number;
  finalAssetId?: string;
  finalUrl?: string;
  finalMock?: boolean;
  concatNote?: string;
  stage?: string;
  note?: string;
  imagePipelineNote?: string;
  videoPipelineNote?: string;
};

export function createInitialViralCopyContext(input: Record<string, unknown>): ViralCopyContext {
  const productAssetIds = Array.isArray(input.productAssetIds)
    ? input.productAssetIds.map(String)
    : [];
  const characterAssetIds = Array.isArray(input.characterAssetIds)
    ? input.characterAssetIds.map(String)
    : Array.isArray(input.modelAssetIds)
      ? input.modelAssetIds.map(String)
      : [];

  return {
    version: 1,
    seed: Math.floor(Math.random() * 2_000_000_000),
    sourceVideoAssetId: input.videoAssetId ? String(input.videoAssetId) : undefined,
    productAssetIds,
    characterAssetIds,
    userPrompt: String(input.prompt ?? input.productPrompt ?? ''),
    region: String(input.region ?? input.targetMarket ?? 'United States'),
    language: String(input.language ?? input.targetLanguage ?? 'English'),
    nsfw: Boolean(input.nsfw),
    resolution: input.resolution ? String(input.resolution) : undefined,
    aspectRatio: input.aspectRatio ? String(input.aspectRatio) : undefined,
    stage: 'validate_input',
    note: 'Source video is user upload only (web scrape deferred).',
  };
}
