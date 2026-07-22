import { randomUUID } from 'node:crypto';
import {
  extractPrompt,
  loadImageApiChannels,
  resolveImageSize,
  type ImageApiConfig,
} from './openai-image.config';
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
  isRetryableHttpStatus,
  ProviderHttpRetryError,
} from './http-retry';

type OpenAiJob = {
  taskId: bigint;
  startedAt: number;
  promise: Promise<ProviderPollResult>;
};

type ImageGenerationResponse = {
  data?: Array<{ url?: string; b64_json?: string }>;
  error?: { message?: string; code?: string };
};

function extFromMime(mimeType: string): string {
  if (mimeType.includes('jpeg') || mimeType.includes('jpg')) return 'jpg';
  if (mimeType.includes('webp')) return 'webp';
  return 'png';
}

function outputsFromPayload(payload: ImageGenerationResponse): Array<{ url: string }> {
  return (
    payload.data
      ?.map((item) => ({
        url: item.url ?? (item.b64_json ? `data:image/png;base64,${item.b64_json}` : ''),
      }))
      .filter((item) => Boolean(item.url)) ?? []
  );
}

export class OpenAiImageProvider implements AiProviderAdapter {
  readonly name = 'openai';
  private readonly jobs = new Map<string, OpenAiJob>();
  private readonly channels: ImageApiConfig[];

  constructor() {
    this.channels = loadImageApiChannels();
  }

  isConfigured(): boolean {
    return this.channels.length > 0;
  }

  channel(): string | null {
    return this.channels[0]?.channel ?? null;
  }

  async submit(input: ProviderSubmitInput): Promise<ProviderSubmitResult> {
    if (this.channels.length === 0) {
      throw new Error(
        'Image API not configured. Set APILIO_API_KEY or OPENAI_HK_API_KEY or IMAGE_API_KEY.',
      );
    }

    const providerTaskId = `openai_${input.taskId}_${randomUUID().slice(0, 8)}`;
    const promise =
      input.input.__mockFail === true
        ? Promise.resolve<ProviderPollResult>({
            status: 'failed',
            errorCode: 'PROVIDER_MOCK_FAILURE',
            errorMessage: 'Simulated failure for smoke test',
          })
        : this.generate(input);
    this.jobs.set(providerTaskId, {
      taskId: input.taskId,
      startedAt: Date.now(),
      promise,
    });
    return { providerTaskId };
  }

  async poll(providerTaskId: string): Promise<ProviderPollResult> {
    const job = this.jobs.get(providerTaskId);
    if (!job) {
      return {
        status: 'failed',
        errorCode: 'PROVIDER_NOT_FOUND',
        errorMessage: 'OpenAI job missing',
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
    const prompt = extractPrompt(input.input);
    const size = resolveImageSize(input.input);
    const quantity = Math.min(Math.max(Number(input.input.quantity ?? 1), 1), 4);
    const references: ProviderImageReference[] = readProviderImageReferences(input.input);
    const errors: string[] = [];
    const callAttempts: ProviderCallAttempt[] = [];

    for (const config of this.channels) {
      const model =
        (input.providerModelCode && input.providerModelCode.trim()) || config.model;
      const result = references.length
        ? await this.requestEdits(config, {
            model,
            prompt,
            size,
            n: quantity,
            references,
          })
        : await this.requestChannel(config, {
            model,
            prompt,
            size,
            n: quantity,
          });
      callAttempts.push(...(result.callAttempts ?? []));

      if (result.status === 'succeeded') {
        return {
          ...result,
          callAttempts,
          outputs: result.outputs?.map((output) => ({
            ...output,
            assetId: output.assetId ?? `asset_result_${input.taskId.toString()}`,
          })),
        };
      }

      const detail = `${config.channel}: ${result.errorMessage ?? result.errorCode ?? 'failed'}`;
      errors.push(detail);
      console.warn(`[provider] image channel failed — ${detail}`);
    }

    return {
      status: 'failed',
      errorCode: 'PROVIDER_UNAVAILABLE',
      errorMessage: errors.join(' | '),
      callAttempts,
    };
  }

  private async requestChannel(
    config: ImageApiConfig,
    body: { model: string; prompt: string; size: string; n: number },
  ): Promise<ProviderPollResult> {
    const callAttempts: ProviderCallAttempt[] = [];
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
          onAttempt: (attempt) => callAttempts.push(attempt),
        },
      );

      const payload = (await response.json().catch(() => ({}))) as ImageGenerationResponse;
      if (!response.ok) {
        const message = payload.error?.message ?? `HTTP ${response.status}`;
        return {
          status: 'failed',
          errorCode:
            isRetryableHttpStatus(response.status)
              ? 'PROVIDER_UNAVAILABLE'
              : payload.error?.code ?? 'PROVIDER_REJECTED',
          errorMessage: message,
          callAttempts,
        };
      }

      const outputs = outputsFromPayload(payload);
      if (outputs.length === 0) {
        return {
          status: 'failed',
          errorCode: 'PROVIDER_EMPTY',
          errorMessage: 'Image API returned no data',
          callAttempts,
        };
      }

      return {
        status: 'succeeded',
        progress: 100,
        outputs,
        callAttempts,
      };
    } catch (error) {
      return {
        status: 'failed',
        errorCode:
          error instanceof ProviderHttpRetryError ? error.code : 'PROVIDER_ERROR',
        errorMessage: error instanceof Error ? error.message : String(error),
        callAttempts,
      };
    }
  }

  private async requestEdits(
    config: ImageApiConfig,
    input: {
      model: string;
      prompt: string;
      size: string;
      n: number;
      references: ProviderImageReference[];
    },
  ): Promise<ProviderPollResult> {
    const callAttempts: ProviderCallAttempt[] = [];
    try {
      const form = new FormData();
      form.set('model', input.model);
      form.set('prompt', input.prompt);
      form.set('size', input.size);
      form.set('n', String(input.n));
      if (config.channel === 'openai_hk') form.set('quality', 'low');
      const fieldName = input.references.length > 1 ? 'image[]' : 'image';
      input.references.forEach((reference, index) => {
        form.append(
          fieldName,
          new Blob([Uint8Array.from(reference.bytes)], { type: reference.mimeType }),
          `reference-${index + 1}.${extFromMime(reference.mimeType)}`,
        );
      });

      const response = await fetchWithProviderRetry(
        `${config.baseUrl}/images/edits`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${config.apiKey}` },
          body: form,
        },
        {
          timeoutMs: Number(process.env.IMAGE_API_TIMEOUT_MS ?? 180_000),
          requestSummary: { channel: config.channel, endpoint: 'images/edits' },
          onAttempt: (attempt) => callAttempts.push(attempt),
        },
      );
      const payload = (await response.json().catch(() => ({}))) as ImageGenerationResponse;
      if (!response.ok) {
        return {
          status: 'failed',
          errorCode:
            isRetryableHttpStatus(response.status)
              ? 'PROVIDER_UNAVAILABLE'
              : payload.error?.code ?? 'PROVIDER_REJECTED',
          errorMessage: payload.error?.message ?? `HTTP ${response.status}`,
          callAttempts,
        };
      }
      const outputs = outputsFromPayload(payload);
      if (outputs.length === 0) {
        return {
          status: 'failed',
          errorCode: 'PROVIDER_EMPTY',
          errorMessage: 'Image edits API returned no data',
          callAttempts,
        };
      }
      console.log(
        `[provider] openai image edits channel=${config.channel} model=${input.model} refs=${input.references.length}`,
      );
      return { status: 'succeeded', progress: 100, outputs, callAttempts };
    } catch (error) {
      return {
        status: 'failed',
        errorCode:
          error instanceof ProviderHttpRetryError ? error.code : 'PROVIDER_ERROR',
        errorMessage: error instanceof Error ? error.message : String(error),
        callAttempts,
      };
    }
  }
}
