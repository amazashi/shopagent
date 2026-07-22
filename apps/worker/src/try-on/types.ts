export const TRY_ON_STEPS = [
  { stepCode: 'validate_input', label: '校验素材与参数' },
  { stepCode: 'compose_prompt', label: '合成绘图提示词 (附录 A)' },
  { stepCode: 'generate_image', label: '参考图生图' },
  { stepCode: 'publish', label: '发布结果' },
] as const;

export type TryOnStepCode = (typeof TRY_ON_STEPS)[number]['stepCode'];

export type TryOnContext = {
  version: 1;
  /** Ordered refs: model first, then clothing, accessories, optional background */
  modelAssetIds: string[];
  clothingAssetIds: string[];
  accessoryAssetIds: string[];
  backgroundAssetIds: string[];
  requirements: string;
  backgroundEnv?: string;
  pose?: string;
  aspectRatio: string;
  nsfw: boolean;
  composedPrompt?: string;
  promptMock?: boolean;
  promptModel?: string;
  resultAssetId?: string;
  resultUrl?: string;
  imageMock?: boolean;
  stage?: string;
  note?: string;
};

export function createInitialTryOnContext(input: Record<string, unknown>): TryOnContext {
  const modelAssetIds = Array.isArray(input.modelAssetIds)
    ? input.modelAssetIds.map(String)
    : Array.isArray(input.characterAssetIds)
      ? input.characterAssetIds.map(String)
      : [];
  const clothingAssetIds = Array.isArray(input.clothingAssetIds)
    ? input.clothingAssetIds.map(String)
    : Array.isArray(input.productAssetIds)
      ? input.productAssetIds.map(String)
      : [];
  const accessoryAssetIds = Array.isArray(input.accessoryAssetIds)
    ? input.accessoryAssetIds.map(String)
    : [];
  const backgroundAssetIds = Array.isArray(input.backgroundAssetIds)
    ? input.backgroundAssetIds.map(String)
    : input.backgroundAssetId
      ? [String(input.backgroundAssetId)]
      : [];

  return {
    version: 1,
    modelAssetIds,
    clothingAssetIds,
    accessoryAssetIds,
    backgroundAssetIds,
    requirements: String(input.requirements ?? input.prompt ?? ''),
    backgroundEnv:
      backgroundAssetIds.length === 0 && input.backgroundEnv
        ? String(input.backgroundEnv)
        : undefined,
    pose: input.pose ? String(input.pose) : undefined,
    aspectRatio: String(input.aspectRatio ?? '3:4'),
    nsfw: Boolean(input.nsfw),
    stage: 'validate_input',
    note: 'Virtual try-on multi-step',
  };
}

export function aspectRatioToImageSize(aspectRatio: string): string {
  switch (aspectRatio) {
    case '16:9':
      return '1792x1024';
    case '9:16':
      return '1024x1792';
    case '1:1':
      return '1024x1024';
    case '4:3':
      return '1024x768';
    case '3:4':
      return '768x1024';
    default:
      return '768x1024';
  }
}

/** Build ordered reference list with 图一/图二 labels for Qwen A */
export function buildOrderedRefLabels(ctx: TryOnContext): {
  orderedAssetIds: string[];
  labels: string[];
  description: string;
} {
  const orderedAssetIds: string[] = [];
  const labels: string[] = [];
  const parts: string[] = [];

  for (const id of ctx.modelAssetIds) {
    orderedAssetIds.push(id);
    const n = orderedAssetIds.length;
    labels.push(`图${n}`);
    parts.push(`图${n}=角色/模特图`);
  }
  for (const id of ctx.clothingAssetIds) {
    orderedAssetIds.push(id);
    const n = orderedAssetIds.length;
    labels.push(`图${n}`);
    parts.push(`图${n}=服装图`);
  }
  for (const id of ctx.accessoryAssetIds) {
    orderedAssetIds.push(id);
    const n = orderedAssetIds.length;
    labels.push(`图${n}`);
    parts.push(`图${n}=配饰图`);
  }
  for (const id of ctx.backgroundAssetIds) {
    orderedAssetIds.push(id);
    const n = orderedAssetIds.length;
    labels.push(`图${n}`);
    parts.push(`图${n}=背景图`);
  }

  return {
    orderedAssetIds,
    labels,
    description: parts.join('；'),
  };
}
