import { randomUUID } from 'node:crypto';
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

type DashScopeImageResponse = {
  output?: {
    choices?: Array<{
      message?: { content?: Array<{ image?: string; type?: string }> };
    }>;
  };
  code?: string;
  message?: string;
};

export function loadDashScopeWanImageKey(): string {
  return (
    process.env.DASHSCOPE_API_KEY?.trim() ||
    process.env.ALIYUN_DASHSCOPE_API_KEY?.trim() ||
    ''
  );
}

export function loadDashScopeWanImageBaseUrl(): string {
  return (
    process.env.DASHSCOPE_API_BASE?.trim() ||
    process.env.DASHSCOPE_HTTP_BASE?.trim() ||
    'https://dashscope.aliyuncs.com'
  ).replace(/\/$/, '');
}

function extractPrompt(input: Record<string, unknown>): string {
  const prompt = input.prompt ?? input.text ?? input.description;
  if (typeof prompt === 'string' && prompt.trim()) return prompt.trim();
  throw new Error('prompt is required for Wan image generation');
}

export function resolveDashScopeWanImageSize(resolutionInput: unknown): '1K' | '2K' {
  const resolution = String(resolutionInput ?? '').toLowerCase();
  if (
    resolution.includes('2048') ||
    resolution.includes('2k') ||
    resolution === 'hd' ||
    resolution === 'ultra'
  ) {
    return '2K';
  }
  return '1K';
}

export async function generateDashScopeWanImage(input: {
  model: string;
  prompt: string;
  resolution?: unknown;
  quantity?: number;
  referenceUrls?: string[];
  promptExtend?: boolean;
  onAttempt?: (attempt: ProviderCallAttempt) => void;
}): Promise<string[]> {
  const key = loadDashScopeWanImageKey();
  if (!key) throw new Error('DASHSCOPE_API_KEY is required for Wan image generation');
  const referenceUrls = (input.referenceUrls ?? []).filter(Boolean).slice(0, 9);
  const response = await fetchWithProviderRetry(
    `${loadDashScopeWanImageBaseUrl()}/api/v1/services/aigc/multimodal-generation/generation`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        'X-DashScope-DataInspection': '{"input":"disable","output":"disable"}',
      },
      body: JSON.stringify({
        model: input.model,
        input: {
          messages: [
            {
              role: 'user',
              content: [
                ...referenceUrls.map((image) => ({ image })),
                { text: input.prompt },
              ],
            },
          ],
        },
        parameters: {
          size: resolveDashScopeWanImageSize(input.resolution),
          n: Math.min(Math.max(Number(input.quantity ?? 1), 1), 4),
          prompt_extend: input.promptExtend ?? true,
          watermark: false,
        },
      }),
    },
    {
      timeoutMs: Number(process.env.IMAGE_API_TIMEOUT_MS ?? 180_000),
      requestSummary: { endpoint: 'multimodal-generation/generation' },
      onAttempt: input.onAttempt,
    },
  );
  const payload = (await response.json().catch(() => ({}))) as DashScopeImageResponse;
  if (!response.ok) {
    throw new ProviderHttpStatusError(
      response.status,
      payload.message ?? payload.code ?? `HTTP ${response.status}`,
    );
  }
  const urls =
    payload.output?.choices
      ?.flatMap((choice) => choice.message?.content ?? [])
      .map((item) => item.image)
      .filter((url): url is string => Boolean(url)) ?? [];
  if (urls.length === 0) throw new Error('Wan image API returned no image URL');
  return urls;
}

export class DashScopeWanImageProvider implements AiProviderAdapter {
  readonly name = 'dashscope-wan-image';
  private readonly jobs = new Map<string, ImageJob>();

  isConfigured(): boolean {
    return Boolean(loadDashScopeWanImageKey());
  }

  supportsModel(modelCode: string, provider?: string): boolean {
    const code = modelCode.toLowerCase();
    const providerCode = (provider ?? '').toLowerCase();
    return (
      ['dashscope', 'aliyun', 'alibaba'].includes(providerCode) &&
      code.includes('wan') &&
      code.includes('image')
    );
  }

  async submit(input: ProviderSubmitInput): Promise<ProviderSubmitResult> {
    if (!this.isConfigured()) {
      throw new Error('DASHSCOPE_API_KEY is required for Wan image generation');
    }

    const providerTaskId = `dashscope_wan_image_${input.taskId}_${randomUUID().slice(0, 8)}`;
    const promise =
      input.input.__mockFail === true
        ? Promise.resolve<ProviderPollResult>({
            status: 'failed',
            errorCode: 'PROVIDER_MOCK_FAILURE',
            errorMessage: 'Simulated Wan image failure',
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
        errorMessage: 'Wan image job missing',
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
    const model = input.providerModelCode?.trim() || input.modelCode;
    const references: ProviderImageReference[] = readProviderImageReferences(input.input);
    const callAttempts: ProviderCallAttempt[] = [];
    try {
      const urls = await generateDashScopeWanImage({
        model,
        prompt: extractPrompt(input.input),
        resolution: input.input.resolution,
        quantity: Number(input.input.quantity ?? 1),
        referenceUrls: references.map((item) => item.url),
        promptExtend:
          typeof input.input.aiRewriting === 'boolean'
            ? input.input.aiRewriting
            : undefined,
        onAttempt: (attempt) => callAttempts.push(attempt),
      });
      console.log(
        `[provider] dashscope-wan-image task=${input.taskId} model=${model} outputs=${urls.length}`,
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
