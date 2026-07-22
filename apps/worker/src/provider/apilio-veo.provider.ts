/**
 * Apilio Veo adapter for free-mode text_to_video / image_to_video.
 */

import {
  generateApilioVeo,
  isApilioVeoConfigured,
  looksLikeApilioVeoModel,
  pollApilioVeoOnce,
  resolveApilioVeoModelCode,
  submitApilioVeo,
} from './apilio-veo';
import type {
  AiProviderAdapter,
  ProviderCallAttempt,
  ProviderPollResult,
  ProviderSubmitInput,
  ProviderSubmitResult,
} from './types';

type VideoJob = {
  taskId: bigint;
  veoTaskId: string;
  model: string;
  startedAt: number;
};

function extractPrompt(input: Record<string, unknown>): string {
  const prompt = input.prompt ?? input.text ?? input.description;
  if (typeof prompt === 'string' && prompt.trim()) return prompt.trim();
  throw new Error('prompt is required for video generation');
}

function extractMediaUrls(input: Record<string, unknown>): string[] {
  const urls: string[] = [];
  const push = (v: unknown) => {
    if (typeof v === 'string' && /^https?:\/\//i.test(v)) urls.push(v);
  };

  push(input.imageUrl);
  push(input.firstFrameUrl);
  push(input.referenceImageUrl);

  if (Array.isArray(input.imageUrls)) input.imageUrls.forEach(push);
  if (Array.isArray(input.mediaUrls)) input.mediaUrls.forEach(push);
  if (Array.isArray(input.referenceImageUrls)) input.referenceImageUrls.forEach(push);

  return [...new Set(urls)];
}

export class ApilioVeoProvider implements AiProviderAdapter {
  readonly name = 'apilio-veo';
  private readonly jobs = new Map<string, VideoJob>();

  isConfigured(): boolean {
    return isApilioVeoConfigured();
  }

  supportsModel(modelCode: string, provider?: string): boolean {
    return looksLikeApilioVeoModel(modelCode, provider);
  }

  async submit(input: ProviderSubmitInput): Promise<ProviderSubmitResult> {
    if (!this.isConfigured()) {
      throw new Error('APILIO_API_KEY is required for Veo video');
    }

    const model = resolveApilioVeoModelCode(
      input.providerModelCode?.trim() || input.modelCode,
    );
    const prompt = extractPrompt(input.input);
    const mediaUrls = extractMediaUrls(input.input);

    if (input.input.__mockFail === true) {
      const providerTaskId = `apilio_veo_fail_${input.taskId}`;
      this.jobs.set(providerTaskId, {
        taskId: input.taskId,
        veoTaskId: 'FAIL',
        model,
        startedAt: Date.now(),
      });
      return { providerTaskId };
    }

    const { taskId: veoTaskId, callAttempts } = await submitApilioVeo(
      {
        model,
        prompt,
        mediaUrls,
        enhancePrompt: input.input.enhancePrompt !== false,
        durationSec: Number(input.input.duration ?? input.input.durationSec ?? 5),
        aspectRatio: input.input.aspectRatio
          ? String(input.input.aspectRatio)
          : undefined,
      },
      {
        requestIdentity: {
          taskId: input.taskId,
          taskStepId: input.taskStepId,
          requestKeySuffix:
            typeof input.input.__requestKeySuffix === 'string'
              ? input.input.__requestKeySuffix
              : undefined,
        },
      },
    );

    const providerTaskId = `apilio_veo_${input.taskId}_${veoTaskId}`;
    this.jobs.set(providerTaskId, {
      taskId: input.taskId,
      veoTaskId,
      model,
      startedAt: Date.now(),
    });
    console.log(
      `[provider] apilio-veo submit task=${input.taskId} model=${model} veoTask=${veoTaskId} media=${mediaUrls.length}`,
    );
    return { providerTaskId, callAttempts };
  }

  async poll(providerTaskId: string): Promise<ProviderPollResult> {
    const job = this.jobs.get(providerTaskId);
    if (!job) {
      return {
        status: 'failed',
        errorCode: 'PROVIDER_NOT_FOUND',
        errorMessage: 'Apilio Veo job missing',
      };
    }

    if (job.veoTaskId === 'FAIL') {
      this.jobs.delete(providerTaskId);
      return {
        status: 'failed',
        errorCode: 'PROVIDER_MOCK_FAILURE',
        errorMessage: 'Simulated Veo failure',
      };
    }

    try {
      const once = await pollApilioVeoOnce(job.veoTaskId);
      if (once.status === 'succeeded' && once.videoUrl) {
        this.jobs.delete(providerTaskId);
        return {
          status: 'succeeded',
          progress: 100,
          outputs: [{ url: once.videoUrl }],
          callAttempts: once.callAttempts,
        };
      }
      if (once.status === 'failed') {
        this.jobs.delete(providerTaskId);
        return {
          status: 'failed',
          errorCode: once.errorCode ?? 'PROVIDER_FAILED',
          errorMessage: once.errorMessage ?? 'Apilio Veo failed',
          callAttempts: once.callAttempts,
        };
      }
      return {
        status: once.status === 'pending' ? 'pending' : 'running',
        progress: once.progress ?? 40,
        callAttempts: once.callAttempts,
      };
    } catch (error) {
      this.jobs.delete(providerTaskId);
      const code = (error as { code?: unknown } | null)?.code;
      const callAttempts = (error as { callAttempts?: unknown } | null)?.callAttempts;
      return {
        status: 'failed',
        errorCode: typeof code === 'string' ? code : 'PROVIDER_ERROR',
        errorMessage: error instanceof Error ? error.message : String(error),
        callAttempts: Array.isArray(callAttempts)
          ? (callAttempts as ProviderCallAttempt[])
          : [],
      };
    }
  }
}

export { generateApilioVeo, isApilioVeoConfigured, looksLikeApilioVeoModel };
