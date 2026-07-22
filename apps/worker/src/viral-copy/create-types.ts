/**
 * Viral create (Create Video / 爆款创作) — no original video; from product + params.
 * Flow matches product diagram: character branch → sheets → Qwen A script → storyboard loop → concat.
 */

export const VIRAL_CREATE_STEPS = [
  { stepCode: 'validate_input', label: '校验素材与参数' },
  { stepCode: 'product_sheet', label: '产品设定图 (附录 D)' },
  { stepCode: 'character_branch', label: '角色分支 (B/C/E)' },
  { stepCode: 'script_plan', label: '分镜脚本 (附录 A)' },
  { stepCode: 'storyboard_loop', label: '分镜图与分组视频' },
  { stepCode: 'concat_publish', label: '拼接成片' },
] as const;

export type ViralCreateStepCode = (typeof VIRAL_CREATE_STEPS)[number]['stepCode'];

export type ViralCreateContext = {
  version: 1;
  seed: number;
  productAssetIds: string[];
  characterAssetIds: string[];
  userPrompt: string;
  /** 禁用角色（图：是否禁用角色） */
  disableCharacters: boolean;
  videoType?: string;
  visualStyle?: string;
  hasBgm?: boolean;
  region: string;
  language: string;
  targetDurationSec: number;
  nsfw: boolean;
  resolution?: string;
  aspectRatio?: string;
  productSheetAssetId?: string;
  productSheetUrl?: string;
  productSheetMock?: boolean;
  characterPlan?: {
    count: number;
    prompts: string[];
    model?: string;
    mock?: boolean;
  };
  characterSheetAssetIds?: string[];
  characterSheetUrls?: string[];
  characterSheetMock?: boolean;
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
  storyboardImageAssetIds?: string[];
  storyboardImageUrls?: string[];
  storyboardImageMock?: boolean;
  clipAssetIds?: string[];
  clipUrls?: string[];
  clipMock?: boolean;
  /** Last-frame bridge images used as next-group i2v first_frame */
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

export function createInitialViralCreateContext(
  input: Record<string, unknown>,
): ViralCreateContext {
  const productAssetIds = Array.isArray(input.productAssetIds)
    ? input.productAssetIds.map(String)
    : [];
  const characterAssetIds = Array.isArray(input.characterAssetIds)
    ? input.characterAssetIds.map(String)
    : Array.isArray(input.modelAssetIds)
      ? input.modelAssetIds.map(String)
      : [];

  const disableCharacters =
    input.disableCharacters === true ||
    input.noCharacter === true ||
    input.hasCharacter === false ||
    String(input.characterMode ?? '').toLowerCase() === 'none';

  const durationRaw = Number(input.duration ?? input.targetDurationSec ?? input.durationSec ?? 20);

  return {
    version: 1,
    seed: Math.floor(Math.random() * 2_000_000_000),
    productAssetIds,
    characterAssetIds,
    userPrompt: String(input.prompt ?? input.productPrompt ?? ''),
    disableCharacters,
    videoType: input.videoType ? String(input.videoType) : 'commercial_tvc',
    visualStyle: input.visualStyle ? String(input.visualStyle) : 'realistic commercial',
    hasBgm: input.hasBgm !== false,
    region: String(input.region ?? input.targetMarket ?? 'United States'),
    language: String(input.language ?? input.targetLanguage ?? 'English'),
    targetDurationSec: Number.isFinite(durationRaw) ? Math.max(5, Math.round(durationRaw)) : 20,
    nsfw: Boolean(input.nsfw),
    resolution: input.resolution ? String(input.resolution) : '720P',
    aspectRatio: input.aspectRatio ? String(input.aspectRatio) : '9:16',
    stage: 'validate_input',
    note: 'Viral create: no source video; product-driven pipeline.',
  };
}
