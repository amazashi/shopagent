/**
 * Image generation for viral_copy (附录 E/F/G).
 * Reuses OpenAI-compatible channels (Apilio / OpenAI-HK).
 * - text-only → /images/generations
 * - with reference image → /images/edits (multipart), fallback to generations with prompt only
 */

import { loadImageApiChannels, type ImageApiConfig } from '../../provider/openai-image.config';
import {
  generateDashScopeWanImage,
  loadDashScopeWanImageKey,
} from '../../provider/dashscope-wan-image.provider';
import {
  generateVolcSeedreamImage,
  resolveSeedreamModelCode,
} from '../../provider/volc-seedream.provider';
import {
  getViralCopyPrompt,
  withSeedanceAnnex,
} from '../prompts/appendix';
import type { ProviderCallAttempt } from '../../provider/types';
import { fetchWithProviderRetry } from '../../provider/http-retry';
import { executeWorkflowProviderCall } from '../../provider/workflow-execution';

export type ViralImageKind = 'product_sheet' | 'character_sheet' | 'storyboard';

export type ViralImageGenResult = {
  url: string;
  model: string;
  channel: string;
  mock?: boolean;
  usedEdits?: boolean;
  referenceCount?: number;
  errors?: string[];
};

type ImageReference = {
  bytes: Buffer;
  mimeType: string;
  filename?: string;
  url?: string;
};

const FALLBACK_E =
  '根据输入的产品参考图，生成标准化产品设定图：主图+辅助视图+细节特写，简约纯色背景，写实准确。';
const FALLBACK_F =
  '根据输入的角色参考图，生成标准化角色设定图：全身主图+辅助视图+细节特写，简约纯色背景，识别特征一致。';
const FALLBACK_G =
  '根据产品图、角色图与分镜脚本，生成专业分镜脚本图，多格镜头排版清晰，可指导视频生成。';

type ImageGenerationResponse = {
  data?: Array<{ url?: string; b64_json?: string }>;
  error?: { message?: string; code?: string };
};

export function isImageGenConfigured(): boolean {
  return Boolean(loadDashScopeWanImageKey()) || loadImageApiChannels().length > 0;
}

export function resolveViralImageModel(input: {
  nsfw?: boolean;
  preferredModelCode?: string;
}): string {
  if (input.nsfw && process.env.VIRAL_COPY_NSFW_IMAGE_MODEL?.trim()) {
    return process.env.VIRAL_COPY_NSFW_IMAGE_MODEL.trim();
  }
  return (
    input.preferredModelCode?.trim() ||
    process.env.VIRAL_COPY_IMAGE_MODEL?.trim() ||
    (loadDashScopeWanImageKey() ? 'wan2.7-image-pro' : '') ||
    process.env.APILIO_IMAGE_MODEL?.trim() ||
    process.env.OPENAI_HK_IMAGE_MODEL?.trim() ||
    'gpt-image-2'
  );
}

function extFromMime(mime: string): string {
  if (mime.includes('jpeg') || mime.includes('jpg')) return 'jpg';
  if (mime.includes('webp')) return 'webp';
  return 'png';
}

function firstOutputUrl(payload: ImageGenerationResponse): string | null {
  const first = payload.data?.[0];
  if (!first) return null;
  if (first.url) return first.url;
  if (first.b64_json) return `data:image/png;base64,${first.b64_json}`;
  return null;
}

async function requestGenerations(
  config: ImageApiConfig,
  body: { model: string; prompt: string; size: string; n: number },
  onAttempt?: (attempt: ProviderCallAttempt) => void,
): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  try {
    const response = await fetchWithProviderRetry(
      `${config.baseUrl}/images/generations`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          ...body,
          ...(config.channel === 'openai_hk' ? { quality: 'low' } : {}),
        }),
      },
      {
        timeoutMs: Number(process.env.IMAGE_API_TIMEOUT_MS ?? 180_000),
        requestSummary: { channel: config.channel, endpoint: 'images/generations' },
        onAttempt,
      },
    );
    const payload = (await response.json().catch(() => ({}))) as ImageGenerationResponse;
    if (!response.ok) {
      return {
        ok: false,
        error: payload.error?.message ?? `HTTP ${response.status}`,
      };
    }
    const url = firstOutputUrl(payload);
    if (!url) return { ok: false, error: 'Image API returned no data' };
    return { ok: true, url };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

async function requestEdits(
  config: ImageApiConfig,
  input: {
    model: string;
    prompt: string;
    size: string;
    images: ImageReference[];
  },
  onAttempt?: (attempt: ProviderCallAttempt) => void,
): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  try {
    const form = new FormData();
    form.set('model', input.model);
    form.set('prompt', input.prompt);
    form.set('size', input.size);
    form.set('n', '1');
    if (config.channel === 'openai_hk') {
      form.set('quality', 'low');
    }
    const imageField = input.images.length > 1 ? 'image[]' : 'image';
    input.images.forEach((image, index) => {
      const bytes = Uint8Array.from(image.bytes);
      const blob = new Blob([bytes], { type: image.mimeType });
      form.append(
        imageField,
        blob,
        image.filename ?? `ref-${index + 1}.${extFromMime(image.mimeType)}`,
      );
    });

    const response = await fetchWithProviderRetry(
      `${config.baseUrl}/images/edits`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
        },
        body: form,
      },
      {
        timeoutMs: Number(process.env.IMAGE_API_TIMEOUT_MS ?? 180_000),
        requestSummary: { channel: config.channel, endpoint: 'images/edits' },
        onAttempt,
      },
    );
    const payload = (await response.json().catch(() => ({}))) as ImageGenerationResponse;
    if (!response.ok) {
      return {
        ok: false,
        error: payload.error?.message ?? `HTTP ${response.status}`,
      };
    }
    const url = firstOutputUrl(payload);
    if (!url) return { ok: false, error: 'Image edits API returned no data' };
    return { ok: true, url };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

export function buildViralImagePrompt(input: {
  kind: ViralImageKind;
  detail: string;
  videoModelCode?: string;
  extraNotes?: string;
  /** Override system prompt (e.g. viral_create 附录 D/E/F) */
  systemPrompt?: string;
  /** Custom seedance annex applier; default viral_copy D */
  applySeedanceAnnex?: (prompt: string, videoModelCode: string) => string;
}): string {
  let system: string;
  if (input.systemPrompt?.trim()) {
    system = input.systemPrompt.trim();
  } else if (input.kind === 'product_sheet') {
    system = getViralCopyPrompt('E', FALLBACK_E);
  } else if (input.kind === 'character_sheet') {
    system = getViralCopyPrompt('F', FALLBACK_F);
  } else {
    system = getViralCopyPrompt('G', FALLBACK_G);
  }

  let prompt = [
    system,
    '',
    '【任务输入】',
    input.detail.trim(),
    input.extraNotes?.trim() ? `\n【补充】\n${input.extraNotes.trim()}` : '',
    '',
    '只输出图像，不要文字说明。',
  ]
    .filter(Boolean)
    .join('\n');

  if (input.videoModelCode) {
    const apply = input.applySeedanceAnnex ?? withSeedanceAnnex;
    prompt = apply(prompt, input.videoModelCode);
  }
  // Image APIs often cap prompt length
  if (prompt.length > 3500) {
    prompt = `${prompt.slice(0, 3490)}…`;
  }
  return prompt;
}

/**
 * Generate one image for viral_copy / viral_create sheets / storyboard.
 */
export type ViralImageGenInput = {
  kind: ViralImageKind;
  detail: string;
  videoModelCode?: string;
  preferredModelCode?: string;
  nsfw?: boolean;
  size?: string;
  /** Prefer first ref with bytes for /images/edits */
  reference?: ImageReference | null;
  /** Ordered refs for models that support multi-image edits. */
  references?: ImageReference[];
  /** Fail instead of falling back to reference-free generations when edits fail. */
  requireReferenceEdit?: boolean;
  extraNotes?: string;
  systemPrompt?: string;
  applySeedanceAnnex?: (prompt: string, videoModelCode: string) => string;
  logTag?: string;
};

export async function generateViralCopyImage(
  input: ViralImageGenInput,
): Promise<ViralImageGenResult> {
  const forceMock =
    process.env.VIRAL_COPY_IMAGE_MOCK === 'true' ||
    process.env.VIRAL_CREATE_IMAGE_MOCK === 'true';
  if (forceMock) return generateViralCopyImageInternal(input);

  const model = resolveViralImageModel({
    nsfw: input.nsfw,
    preferredModelCode: input.preferredModelCode,
  });
  const lowerModel = model.toLowerCase();
  const provider =
    lowerModel.includes('wan') && lowerModel.includes('image')
      ? 'dashscope-wan-image'
      : lowerModel.includes('seedream')
        ? 'volc-seedream'
        : 'openai-image';

  return executeWorkflowProviderCall({
    provider,
    modelCode: model,
    modelType: 'image',
    operation: 'workflow_image',
    requestSummary: {
      kind: input.kind,
      logTag: input.logTag ?? 'viral_copy',
      referenceCount: input.references?.length ?? (input.reference ? 1 : 0),
    },
    execute: (onAttempt) => generateViralCopyImageInternal(input, onAttempt),
  });
}

async function generateViralCopyImageInternal(
  input: ViralImageGenInput,
  onAttempt?: (attempt: ProviderCallAttempt) => void,
): Promise<ViralImageGenResult> {
  const forceMock =
    process.env.VIRAL_COPY_IMAGE_MOCK === 'true' ||
    process.env.VIRAL_CREATE_IMAGE_MOCK === 'true';
  const tag = input.logTag ?? 'viral_copy';

  if (forceMock) {
    console.warn(
      `[${tag}] image_gen MOCK kind=${input.kind} forceMock=${forceMock}`,
    );
    return {
      mock: true,
      model: 'mock',
      channel: 'mock',
      url: 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=1024&h=1024&fit=crop',
    };
  }

  const model = resolveViralImageModel({
    nsfw: input.nsfw,
    preferredModelCode: input.preferredModelCode,
  });
  const size = input.size ?? '1024x1024';
  const prompt = buildViralImagePrompt({
    kind: input.kind,
    detail: input.detail,
    videoModelCode: input.videoModelCode,
    extraNotes: input.extraNotes,
    systemPrompt: input.systemPrompt,
    applySeedanceAnnex: input.applySeedanceAnnex,
  });

  const references = input.references?.length
    ? input.references.filter((item) => item.bytes?.length || item.url)
    : input.reference && (input.reference.bytes?.length || input.reference.url)
      ? [input.reference]
      : [];
  if (input.requireReferenceEdit && references.length === 0) {
    throw new Error(`${tag} image_gen requires at least one reference image`);
  }

  const referenceUrls = references.map(
    (item) => item.url ?? `data:${item.mimeType};base64,${item.bytes.toString('base64')}`,
  );
  const lowerModel = model.toLowerCase();
  if (lowerModel.includes('wan') && lowerModel.includes('image')) {
    const urls = await generateDashScopeWanImage({
      model,
      prompt,
      resolution: size,
      quantity: 1,
      referenceUrls,
      onAttempt,
    });
    console.log(
      `[${tag}] image_gen wan ok kind=${input.kind} model=${model} refs=${referenceUrls.length}`,
    );
    return {
      url: urls[0],
      model,
      channel: 'dashscope-wan-image',
      usedEdits: referenceUrls.length > 0,
      referenceCount: referenceUrls.length,
    };
  }

  if (lowerModel.includes('seedream')) {
    const providerModel = resolveSeedreamModelCode(model);
    const urls = await generateVolcSeedreamImage({
      model: providerModel,
      prompt,
      resolution: size,
      referenceUrls,
      onAttempt,
    });
    console.log(
      `[${tag}] image_gen seedream ok kind=${input.kind} model=${providerModel} refs=${referenceUrls.length}`,
    );
    return {
      url: urls[0],
      model: providerModel,
      channel: 'volc-seedream',
      usedEdits: referenceUrls.length > 0,
      referenceCount: referenceUrls.length,
    };
  }

  const channels = loadImageApiChannels();
  if (channels.length === 0) {
    console.warn(`[${tag}] image_gen MOCK kind=${input.kind} configured=false`);
    return {
      mock: true,
      model: 'mock',
      channel: 'mock',
      url: 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=1024&h=1024&fit=crop',
    };
  }

  const errors: string[] = [];

  for (const config of channels) {
    // Prefer edits when we have reference bytes
    if (references.length > 0) {
      const edited = await requestEdits(config, {
        model,
        prompt,
        size,
        images: references,
      }, onAttempt);
      if (edited.ok) {
        console.log(
          `[${tag}] image_gen edits ok channel=${config.channel} kind=${input.kind} model=${model} refs=${references.length}`,
        );
        return {
          url: edited.url,
          model,
          channel: config.channel,
          usedEdits: true,
          referenceCount: references.length,
        };
      }
      errors.push(`${config.channel}/edits: ${edited.error}`);
      console.warn(`[${tag}] image edits failed — ${config.channel}: ${edited.error}`);
      if (input.requireReferenceEdit) {
        continue;
      }
    }

    const gen = await requestGenerations(config, {
      model,
      prompt,
      size,
      n: 1,
    }, onAttempt);
    if (gen.ok) {
      console.log(
        `[${tag}] image_gen generations ok channel=${config.channel} kind=${input.kind} model=${model}`,
      );
      return {
        url: gen.url,
        model,
        channel: config.channel,
        usedEdits: false,
      };
    }
    errors.push(`${config.channel}/generations: ${gen.error}`);
    console.warn(`[${tag}] image generations failed — ${config.channel}: ${gen.error}`);
  }

  throw new Error(`${tag} image_gen failed (${input.kind}): ${errors.join(' | ')}`);
}
