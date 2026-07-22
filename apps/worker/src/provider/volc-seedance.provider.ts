/**
 * Volcengine Ark Seedance adapter for free-mode text_to_video / image_to_video.
 */

import {
  generateVolcSeedance,
  isVolcSeedanceConfigured,
  looksLikeVolcSeedanceModel,
  pollVolcSeedanceOnce,
  resolveVolcSeedanceModelCode,
  submitVolcSeedance,
} from './volc-seedance';
import type {
  AiProviderAdapter,
  ProviderCallAttempt,
  ProviderPollResult,
  ProviderSubmitInput,
  ProviderSubmitResult,
} from './types';

type VideoJob = {
  taskId: bigint;
  volcTaskId: string;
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
  push(input.lastFrameUrl);
  push(input.referenceImageUrl);

  if (Array.isArray(input.imageUrls)) input.imageUrls.forEach(push);
  if (Array.isArray(input.mediaUrls)) input.mediaUrls.forEach(push);
  if (Array.isArray(input.referenceImageUrls)) input.referenceImageUrls.forEach(push);

  return [...new Set(urls)];
}

export class VolcSeedanceProvider implements AiProviderAdapter {
  readonly name = 'volc-seedance';
  private readonly jobs = new Map<string, VideoJob>();

  isConfigured(): boolean {
    return isVolcSeedanceConfigured();
  }

  supportsModel(modelCode: string, provider?: string): boolean {
    return looksLikeVolcSeedanceModel(modelCode, provider);
  }

  async submit(input: ProviderSubmitInput): Promise<ProviderSubmitResult> {
    if (!this.isConfigured()) {
      throw new Error('VOLCENGINE_API_KEY is required for Seedance video');
    }

    const model = resolveVolcSeedanceModelCode(
      input.providerModelCode?.trim() || input.modelCode,
    );
    const prompt = extractPrompt(input.input);
    const mediaUrls = extractMediaUrls(input.input);
    const videoUrl =
      typeof input.input.__videoUrl === 'string' ? input.input.__videoUrl : undefined;
    const referenceImageUrls = Array.isArray(input.input.referenceImageUrls)
      ? input.input.referenceImageUrls.map(String)
      : [];
    const referenceVideoUrls = Array.isArray(input.input.referenceVideoUrls)
      ? input.input.referenceVideoUrls.map(String)
      : [];
    const referenceAudioUrls = Array.isArray(input.input.referenceAudioUrls)
      ? input.input.referenceAudioUrls.map(String)
      : [];
    const usesStructuredReferences = ['video_edit', 'reference_video'].includes(
      input.featureCode,
    );

    if (input.input.__mockFail === true) {
      const providerTaskId = `volc_seedance_fail_${input.taskId}`;
      this.jobs.set(providerTaskId, {
        taskId: input.taskId,
        volcTaskId: 'FAIL',
        model,
        startedAt: Date.now(),
      });
      return { providerTaskId };
    }

    const { taskId: volcTaskId, callAttempts } = await submitVolcSeedance(
      {
        model,
        prompt,
        mediaUrls: usesStructuredReferences ? [] : mediaUrls,
        videoUrl: input.featureCode === 'video_edit' ? videoUrl : undefined,
        referenceImageUrls: usesStructuredReferences ? referenceImageUrls : undefined,
        referenceVideoUrls:
          input.featureCode === 'reference_video' ? referenceVideoUrls : undefined,
        referenceAudioUrls:
          input.featureCode === 'reference_video' ? referenceAudioUrls : undefined,
        durationSec: Number(input.input.duration ?? input.input.durationSec ?? 5),
        resolution: String(input.input.resolution ?? '720p'),
        aspectRatio: String(input.input.aspectRatio ?? '16:9'),
        seed: input.input.seed != null ? Number(input.input.seed) : undefined,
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

    const providerTaskId = `volc_seedance_${input.taskId}_${volcTaskId}`;
    this.jobs.set(providerTaskId, {
      taskId: input.taskId,
      volcTaskId,
      model,
      startedAt: Date.now(),
    });
    console.log(
      `[provider] volc-seedance submit task=${input.taskId} model=${model} volcTask=${volcTaskId} media=${mediaUrls.length} edit=${input.featureCode === 'video_edit'}`,
    );
    return { providerTaskId, callAttempts };
  }

  async poll(providerTaskId: string): Promise<ProviderPollResult> {
    const job = this.jobs.get(providerTaskId);
    if (!job) {
      return {
        status: 'failed',
        errorCode: 'PROVIDER_NOT_FOUND',
        errorMessage: 'Volc Seedance job missing',
      };
    }

    if (job.volcTaskId === 'FAIL') {
      this.jobs.delete(providerTaskId);
      return {
        status: 'failed',
        errorCode: 'PROVIDER_MOCK_FAILURE',
        errorMessage: 'Simulated Seedance failure',
      };
    }

    try {
      const once = await pollVolcSeedanceOnce(job.volcTaskId);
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
          errorMessage: once.errorMessage ?? 'Volc Seedance failed',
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

export {
  generateVolcSeedance,
  isVolcSeedanceConfigured,
  looksLikeVolcSeedanceModel,
};
