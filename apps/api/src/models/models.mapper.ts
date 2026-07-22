type AiModelRow = {
  modelCode: string;
  displayName: string;
  provider: string;
  status: string;
  nsfwAllowed: boolean;
};

type ModelCapabilityRow = {
  capability: string;
  maxReferenceImages: number;
  maxReferenceVideos: number;
  maxReferenceAudios: number;
  supportsFirstLastFrame: boolean;
  durationMin: number | null;
  durationMax: number | null;
  supportedRatios: unknown;
  supportedResolutions: unknown;
  config: unknown;
};

type ModelPricingRuleRow = {
  basePoints: bigint;
  status: string;
};

export type ModelCapabilityDto = {
  modelId: string;
  displayName: string;
  provider: string;
  enabled: boolean;
  allowedModes: string[];
  resolutions: string[];
  aspectRatios: string[];
  durationRange?: [number, number];
  maxReferenceImages?: number;
  maxReferenceVideos?: number;
  maxReferenceAudios?: number;
  maxReferenceMediaTotal?: number;
  supportsFirstLastFrame: boolean;
  nsfwAllowed: boolean;
  estimatedCredits: number;
};

function parseJsonStringArray(value: unknown): string[] {
  if (!value) return [];
  if (Array.isArray(value)) return value.map(String);
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value) as unknown;
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  }
  return [];
}

export function matchesFeatureCode(featureCode: string, allowedModes: string[]): boolean {
  if (!featureCode) return true;
  // Prefer exact capability match so image_to_video is not treated as text_to_image.
  if (allowedModes.includes(featureCode)) return true;
  // Fallback for composite product features that map onto image/video capability groups.
  if (
    ['image_set', 'try_on'].includes(featureCode) &&
    allowedModes.some((mode) => mode.includes('image'))
  ) {
    return true;
  }
  if (
    ['viral_copy', 'viral_create'].includes(featureCode) &&
    allowedModes.some(
      (mode) =>
        mode === 'text_to_video' ||
        mode === 'image_to_video' ||
        mode === 'reference_video' ||
        mode === 'video_edit',
    )
  ) {
    return true;
  }
  // translate / digital_human: only show models when feature_model_mappings exist (listByFeatureMapping).
  // Do not heuristic-match qwen video_understand as a selectable generation model.
  if (featureCode === 'translate' || featureCode === 'digital_human') {
    return false;
  }
  return false;
}

export function toModelCapabilityDto(
  model: AiModelRow,
  capabilities: ModelCapabilityRow[],
  pricingRules: ModelPricingRuleRow[],
): ModelCapabilityDto {
  const allowedModes = [...new Set(capabilities.map((item) => item.capability))];
  const resolutions = [
    ...new Set(capabilities.flatMap((item) => parseJsonStringArray(item.supportedResolutions))),
  ];
  const aspectRatios = [
    ...new Set(capabilities.flatMap((item) => parseJsonStringArray(item.supportedRatios))),
  ];

  const durationMins = capabilities
    .map((item) => item.durationMin)
    .filter((value): value is number => value != null);
  const durationMaxs = capabilities
    .map((item) => item.durationMax)
    .filter((value): value is number => value != null);
  const durationRange =
    durationMins.length > 0 && durationMaxs.length > 0
      ? ([Math.min(...durationMins), Math.max(...durationMaxs)] as [number, number])
      : undefined;

  const maxReferenceImages = capabilities.reduce(
    (max, item) => Math.max(max, item.maxReferenceImages),
    0,
  );
  const maxReferenceVideos = capabilities.reduce(
    (max, item) => Math.max(max, item.maxReferenceVideos),
    0,
  );
  const maxReferenceAudios = capabilities.reduce(
    (max, item) => Math.max(max, item.maxReferenceAudios),
    0,
  );
  const maxReferenceMediaTotal = capabilities.reduce((max, item) => {
    if (!item.config || typeof item.config !== 'object' || Array.isArray(item.config)) {
      return max;
    }
    const value = Number(
      (item.config as Record<string, unknown>).maxReferenceMediaTotal,
    );
    return Number.isFinite(value) && value > 0 ? Math.max(max, value) : max;
  }, 0);
  const supportsFirstLastFrame = capabilities.some(
    (item) => item.supportsFirstLastFrame,
  );

  const activePricing = pricingRules.filter((rule) => rule.status === 'active');
  const estimatedCredits =
    activePricing.length > 0
      ? Number(activePricing.reduce((min, rule) => (rule.basePoints < min ? rule.basePoints : min), activePricing[0].basePoints))
      : 0;

  return {
    modelId: model.modelCode,
    displayName: model.displayName,
    provider: model.provider,
    enabled: model.status === 'active',
    allowedModes,
    resolutions,
    aspectRatios,
    durationRange,
    maxReferenceImages: maxReferenceImages > 0 ? maxReferenceImages : undefined,
    maxReferenceVideos: maxReferenceVideos > 0 ? maxReferenceVideos : undefined,
    maxReferenceAudios: maxReferenceAudios > 0 ? maxReferenceAudios : undefined,
    maxReferenceMediaTotal:
      maxReferenceMediaTotal > 0 ? maxReferenceMediaTotal : undefined,
    supportsFirstLastFrame,
    nsfwAllowed: model.nsfwAllowed,
    estimatedCredits,
  };
}
