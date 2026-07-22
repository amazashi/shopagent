/**
 * DashScope video adapter for free-mode text_to_video / image_to_video / reference_video.
 */

import {
  generateDashScopeVideo,
  inferVideoMode,
  isDashScopeVideoConfigured,
  looksLikeDashScopeVideoModel,
  pollDashScopeVideoOnce,
  resolveDashScopeVideoModelCode,
  resolveDashScopeVideoModelForMode,
  submitDashScopeVideo,
  type DashScopeVideoMode,
} from './dashscope-video';
import type {
  AiProviderAdapter,
  ProviderCallAttempt,
  ProviderPollResult,
  ProviderSubmitInput,
  ProviderSubmitResult,
} from './types';

type VideoJob = {
  taskId: bigint;
  dashTaskId: string;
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

  // asset public ids are not resolved here — free-mode should pass http urls in input when available
  return [...new Set(urls)];
}

export class DashScopeVideoProvider implements AiProviderAdapter {
  readonly name = 'dashscope-video';
  private readonly jobs = new Map<string, VideoJob>();

  isConfigured(): boolean {
    return isDashScopeVideoConfigured();
  }

  supportsModel(modelCode: string, provider?: string): boolean {
    return looksLikeDashScopeVideoModel(modelCode, provider);
  }

  async submit(input: ProviderSubmitInput): Promise<ProviderSubmitResult> {
    if (!this.isConfigured()) {
      throw new Error('DASHSCOPE_API_KEY is required for DashScope video');
    }

    const catalogModel = resolveDashScopeVideoModelCode(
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
    const mode: DashScopeVideoMode = inferVideoMode(
      catalogModel,
      input.featureCode,
      mediaUrls.length,
    );

    // i2v/r2v without media → fall back to t2v rather than fail free-mode hard
    const hasRequiredMedia = mode === 'edit' ? Boolean(videoUrl) : mediaUrls.length > 0;
    const effectiveMode: DashScopeVideoMode =
      mode !== 't2v' && !hasRequiredMedia ? 't2v' : mode;
    const model = resolveDashScopeVideoModelForMode(catalogModel, effectiveMode);

    if (input.input.__mockFail === true) {
      const providerTaskId = `dashscope_video_fail_${input.taskId}`;
      this.jobs.set(providerTaskId, {
        taskId: input.taskId,
        dashTaskId: 'FAIL',
        model,
        startedAt: Date.now(),
      });
      return { providerTaskId };
    }

    const { taskId: dashTaskId, callAttempts } = await submitDashScopeVideo(
      {
        model,
        prompt,
        mode: effectiveMode,
        mediaUrls: effectiveMode === 'edit' ? [] : mediaUrls,
        referenceImageUrls,
        referenceVideoUrls,
        referenceAudioUrls,
        videoUrl: effectiveMode === 'edit' ? videoUrl : undefined,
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

    const providerTaskId = `dashscope_video_${input.taskId}_${dashTaskId}`;
    this.jobs.set(providerTaskId, {
      taskId: input.taskId,
      dashTaskId,
      model,
      startedAt: Date.now(),
    });
    console.log(
      `[provider] dashscope-video submit task=${input.taskId} model=${model} mode=${effectiveMode} dashTask=${dashTaskId}`,
    );
    return { providerTaskId, callAttempts };
  }

  async poll(providerTaskId: string): Promise<ProviderPollResult> {
    const job = this.jobs.get(providerTaskId);
    if (!job) {
      return {
        status: 'failed',
        errorCode: 'PROVIDER_NOT_FOUND',
        errorMessage: 'DashScope video job missing',
      };
    }

    if (job.dashTaskId === 'FAIL') {
      this.jobs.delete(providerTaskId);
      return {
        status: 'failed',
        errorCode: 'PROVIDER_MOCK_FAILURE',
        errorMessage: 'Simulated video failure',
      };
    }

    try {
      const once = await pollDashScopeVideoOnce(job.dashTaskId);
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
          errorMessage: once.errorMessage ?? 'DashScope video failed',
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

// re-export helper for orchestrators
export { generateDashScopeVideo, isDashScopeVideoConfigured, looksLikeDashScopeVideoModel };
