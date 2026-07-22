export const IMAGE_SET_STEPS = [
  { stepCode: 'validate_input', label: '校验素材与参数' },
  { stepCode: 'prompt_groups', label: '分组绘图提示词 (附录 A)' },
  { stepCode: 'loop_images', label: '循环参考生图' },
  { stepCode: 'publish', label: '汇总发布' },
] as const;

export type ImageSetStepCode = (typeof IMAGE_SET_STEPS)[number]['stepCode'];

export type ImageSetGroup = {
  index: number;
  imageType: string;
  goal?: string;
  prompt: string;
};

export type ImageSetContext = {
  version: 1;
  productAssetIds: string[];
  characterAssetIds: string[];
  userPrompt: string;
  imageTypes: string[];
  imageTypeInstructions: Record<string, string>;
  region: string;
  language: string;
  platform: string;
  visualStyle: string;
  aspectRatio: string;
  nsfw: boolean;
  groups?: ImageSetGroup[];
  groupsMock?: boolean;
  groupsModel?: string;
  resultAssetIds?: string[];
  resultUrls?: string[];
  imagesMock?: boolean;
  stage?: string;
  note?: string;
};

const DEFAULT_IMAGE_TYPES = [
  'Main Image',
  'Key Selling Points',
  'Usage Scenarios',
  'Multi-angle Views',
];

export const LISTING_IMAGE_TYPE_INSTRUCTIONS: Record<string, string> = {
  'Main Image': 'Create a clean hero product image with the product centered, visually dominant, and presented on an uncluttered commercial background.',
  'Usage Scenarios': 'Show the product in a realistic usage scenario with the intended audience and use context clearly visible.',
  'Detail Shots': 'Create close-up views that clearly show important product details, materials, textures, and functional parts.',
  'Size Chart': 'Create a clear and readable size or dimension chart using only measurements supplied by the user.',
  'Craftsmanship Details': 'Highlight construction quality, manufacturing details, stitching, finishing, or other relevant craftsmanship.',
  Ingredients: 'Present the supplied ingredients or material composition clearly without inventing ingredients, effects, or certifications.',
  Recommendations: 'Create a recommendation image showing suitable use, pairing, selection, or purchase guidance based on supplied facts.',
  'Key Selling Points': 'Visualize the product core selling points with concise, readable callouts grounded in the supplied product information.',
  'Multi-angle Views': 'Show the same product consistently from multiple useful viewing angles in one commercial composition.',
  'Brand Story': 'Communicate the supplied brand background, values, identity, and product relationship without inventing brand claims.',
  Specifications: 'Present supplied specifications such as model, material, capacity, dimensions, or compatibility in a structured layout.',
  'Before & After': 'Create a truthful before-and-after comparison based only on supplied evidence, without exaggerated or unsupported results.',
  'After-sales Service': 'Illustrate supplied warranty, support, return, delivery, or after-sales commitments in a trustworthy service graphic.',
  'Product Series': 'Show the supplied product family, variants, colors, models, or series relationships with consistent product identity.',
};

export const LISTING_IMAGE_TYPES = Object.keys(LISTING_IMAGE_TYPE_INSTRUCTIONS);

export function createInitialImageSetContext(
  input: Record<string, unknown>,
): ImageSetContext {
  const productAssetIds = Array.isArray(input.productAssetIds)
    ? input.productAssetIds.map(String)
    : [];
  const characterAssetIds = Array.isArray(input.characterAssetIds)
    ? input.characterAssetIds.map(String)
    : Array.isArray(input.modelAssetIds)
      ? input.modelAssetIds.map(String)
      : [];

  let imageTypes: string[] = [];
  if (Array.isArray(input.imageTypes) && input.imageTypes.length) {
    imageTypes = input.imageTypes.map(String);
  } else if (typeof input.imageTypes === 'string' && input.imageTypes.trim()) {
    imageTypes = input.imageTypes.split(',').map((s) => s.trim()).filter(Boolean);
  } else {
    imageTypes = [...DEFAULT_IMAGE_TYPES];
  }

  return {
    version: 1,
    productAssetIds,
    characterAssetIds,
    userPrompt: String(input.prompt ?? input.productPrompt ?? ''),
    imageTypes,
    imageTypeInstructions: Object.fromEntries(
      imageTypes.map((imageType) => [
        imageType,
        LISTING_IMAGE_TYPE_INSTRUCTIONS[imageType] ?? `Create one ${imageType} image.`,
      ]),
    ),
    region: String(input.region ?? input.targetMarket ?? 'United States'),
    language: String(input.language ?? input.targetLanguage ?? 'English'),
    platform: String(input.platform ?? input.targetPlatform ?? 'Amazon'),
    visualStyle: String(input.visualStyle ?? 'Hyper-realistic Photography'),
    aspectRatio: String(input.aspectRatio ?? '1:1'),
    nsfw: Boolean(input.nsfw),
    stage: 'validate_input',
    note: 'Listing image set multi-step',
  };
}

export function aspectRatioToImageSize(aspectRatio: string): string {
  switch (aspectRatio) {
    case '16:9':
      return '1792x1024';
    case '9:16':
      return '1024x1792';
    case '4:3':
      return '1024x768';
    case '3:4':
      return '768x1024';
    default:
      return '1024x1024';
  }
}
