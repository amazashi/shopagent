import { randomUUID } from 'node:crypto';
import { loadVolcApiBase, loadVolcApiKey } from './volc-seedance';
import type {
  AiProviderAdapter,
  ProviderCallAttempt,
  ProviderImageReference,
  ProviderPollResult,
  ProviderSubmitInput,
  ProviderSubmitResult,
} from './types';
import { readProviderImageReferences } from './types';
import {
  fetchWithProviderRetry,
  ProviderHttpRetryError,
  ProviderHttpStatusError,
} from './http-retry';

type ImageJob = {
  promise: Promise<ProviderPollResult>;
};

type SeedreamResponse = {
  data?: Array<{ url?: string; b64_json?: string }>;
  error?: { code?: string; message?: string };
};

function extractPrompt(input: Record<string, unknown>): string {
  const prompt = input.prompt ?? input.text ?? input.description;
  if (typeof prompt === 'string' && prompt.trim()) return prompt.trim();
  throw new Error('prompt is required for Seedream image generation');
}

export function resolveSeedreamModelCode(modelCode: string): string {
  const code = modelCode.trim();
  if (code.toLowerCase() === 'doubao-seedream-4.5') {
    return process.env.VOLC_SEEDREAM_MODEL?.trim() || 'doubao-seedream-4-5-251128';
  }
  return code;
}

export function resolveSeedreamImageSize(
  resolutionInput: unknown,
  aspectRatioInput?: unknown,
): string {
  const resolution = String(resolutionInput ?? '').toLowerCase();
  const explicitRatio = String(aspectRatioInput ?? '');
  const sizeMatch = resolution.match(/(\d+)x(\d+)/);
  const inferredRatio = sizeMatch
    ? Number(sizeMatch[1]) === Number(sizeMatch[2])
      ? '1:1'
      : Number(sizeMatch[1]) > Number(sizeMatch[2])
        ? Number(sizeMatch[1]) / Number(sizeMatch[2]) > 1.5
          ? '16:9'
          : '4:3'
        : Number(sizeMatch[2]) / Number(sizeMatch[1]) > 1.5
          ? '9:16'
          : '3:4'
    : '1:1';
  const ratio = explicitRatio || inferredRatio;
  const is4K = resolution.includes('4096') || resolution.includes('4k') || resolution === 'ultra';
  const sizes = is4K
    ? {
        '1:1': '4096x4096',
        '4:3': '4096x3072',
        '3:4': '3072x4096',
        '16:9': '4096x2304',
        '9:16': '2304x4096',
      }
    : {
        '1:1': '2048x2048',
        '4:3': '2304x1728',
        '3:4': '1728x2304',
        '16:9': '2560x1440',
        '9:16': '1440x2560',
      };
  return sizes[ratio as keyof typeof sizes] ?? sizes['1:1'];
}

export async function generateVolcSeedreamImage(input: {
  model: string;
  prompt: string;
  resolution?: unknown;
  aspectRatio?: unknown;
  referenceUrls?: string[];
  optimizePrompt?: boolean;
  onAttempt?: (attempt: ProviderCallAttempt) => void;
}): Promise<string[]> {
  const key = loadVolcApiKey();
  if (!key) throw new Error('VOLCENGINE_API_KEY is required for Seedream image generation');
  const referenceUrls = (input.referenceUrls ?? []).filter(Boolean).slice(0, 14);
  const response = await fetchWithProviderRetry(
    `${loadVolcApiBase()}/images/generations`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: resolveSeedreamModelCode(input.model),
        prompt: input.prompt,
        ...(referenceUrls.length > 0 ? { image: referenceUrls } : {}),
        size: resolveSeedreamImageSize(input.resolution, input.aspectRatio),
        ...(input.optimizePrompt
          ? { optimize_prompt_options: { mode: 'standard' } }
          : {}),
        watermark: false,
        response_format: 'url',
      }),
    },
    {
      timeoutMs: Number(process.env.IMAGE_API_TIMEOUT_MS ?? 180_000),
      requestSummary: { endpoint: 'images/generations' },
      onAttempt: input.onAttempt,
    },
  );
  const payload = (await response.json().catch(() => ({}))) as SeedreamResponse;
  if (!response.ok) {
    throw new ProviderHttpStatusError(
      response.status,
      payload.error?.message ?? payload.error?.code ?? `HTTP ${response.status}`,
    );
  }
  const urls =
    payload.data
      ?.map((item) => item.url ?? (item.b64_json ? `data:image/png;base64,${item.b64_json}` : ''))
      .filter(Boolean) ?? [];
  if (urls.length === 0) throw new Error('Seedream API returned no image URL');
  return urls;
}

export class VolcSeedreamProvider implements AiProviderAdapter {
  readonly name = 'volc-seedream';
  private readonly jobs = new Map<string, ImageJob>();

  isConfigured(): boolean {
    return Boolean(loadVolcApiKey());
  }

  supportsModel(modelCode: string, provider?: string): boolean {
    const code = modelCode.toLowerCase();
    const providerCode = (provider ?? '').toLowerCase();
    return (
      ['volc', 'volcengine', 'ark', 'bytedance'].includes(providerCode) &&
      (code.includes('seedream') || code.includes('doubao-seedream'))
    );
  }

  async submit(input: ProviderSubmitInput): Promise<ProviderSubmitResult> {
    if (!this.isConfigured()) {
      throw new Error('VOLCENGINE_API_KEY is required for Seedream image generation');
    }

    const providerTaskId = `volc_seedream_${input.taskId}_${randomUUID().slice(0, 8)}`;
    const promise =
      input.input.__mockFail === true
        ? Promise.resolve<ProviderPollResult>({
            status: 'failed',
            errorCode: 'PROVIDER_MOCK_FAILURE',
            errorMessage: 'Simulated Seedream failure',
          })
        : this.generate(input);
    this.jobs.set(providerTaskId, { promise });
    return { providerTaskId };
  }

  async poll(providerTaskId: string): Promise<ProviderPollResult> {
    const job = this.jobs.get(providerTaskId);
    if (!job) {
      return {
        status: 'failed',
        errorCode: 'PROVIDER_NOT_FOUND',
        errorMessage: 'Seedream image job missing',
      };
    }
    try {
      const result = await job.promise;
      this.jobs.delete(providerTaskId);
      return result;
    } catch (error) {
      this.jobs.delete(providerTaskId);
      return {
        status: 'failed',
        errorCode: 'PROVIDER_ERROR',
        errorMessage: error instanceof Error ? error.message : String(error),
      };
    }
  }

  private async generate(input: ProviderSubmitInput): Promise<ProviderPollResult> {
    const model = resolveSeedreamModelCode(input.providerModelCode?.trim() || input.modelCode);
    const references: ProviderImageReference[] = readProviderImageReferences(input.input);
    const callAttempts: ProviderCallAttempt[] = [];
    try {
      const urls = await generateVolcSeedreamImage({
        model,
        prompt: extractPrompt(input.input),
        resolution: input.input.resolution,
        aspectRatio: input.input.aspectRatio,
        referenceUrls: references.map((item) => item.url),
        optimizePrompt: input.input.aiRewriting === true,
        onAttempt: (attempt) => callAttempts.push(attempt),
      });
      console.log(
        `[provider] volc-seedream task=${input.taskId} model=${model} size=${resolveSeedreamImageSize(input.input.resolution, input.input.aspectRatio)} outputs=${urls.length}`,
      );
      return {
        status: 'succeeded',
        progress: 100,
        outputs: urls.map((url) => ({ url })),
        callAttempts,
      };
    } catch (error) {
      return {
        status: 'failed',
        errorCode:
          error instanceof ProviderHttpStatusError || error instanceof ProviderHttpRetryError
            ? error.code
            : 'PROVIDER_ERROR',
        errorMessage: error instanceof Error ? error.message : String(error),
        callAttempts,
      };
    }
  }
}
