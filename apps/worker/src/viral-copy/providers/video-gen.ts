/**
 * Video generation helper for viral_copy storyboard groups.
 */

import {
  generateDashScopeVideo,
  inferVideoMode,
  isDashScopeVideoConfigured,
  resolveDashScopeVideoModelCode,
  type DashScopeVideoMode,
} from '../../provider/dashscope-video';
import type { ProviderCallAttempt } from '../../provider/types';
import {
  currentWorkflowProviderContext,
  executeWorkflowProviderCall,
} from '../../provider/workflow-execution';

export type ViralVideoGenResult = {
  url: string;
  model: string;
  taskId: string;
  mode: DashScopeVideoMode;
  mock?: boolean;
};

export function isViralVideoConfigured(): boolean {
  return isDashScopeVideoConfigured() && process.env.VIRAL_COPY_VIDEO_MOCK !== 'true';
}

export type ViralVideoGenInput = {
  videoModelCode: string;
  prompt: string;
  /** Prefer storyboard / product / character sheet public URLs */
  referenceImageUrls?: string[];
  /**
   * Continuity first frame (previous clip last frame).
   * When present, forces i2v and uses this URL as DashScope `first_frame`.
   */
  firstFrameUrl?: string;
  durationSec?: number;
  resolution?: string;
  aspectRatio?: string;
  seed?: number;
  preferMode?: DashScopeVideoMode;
  /** Stable identity for one clip inside a multi-video workflow step. */
  requestKeySuffix?: string;
};

export async function generateViralCopyVideo(
  input: ViralVideoGenInput,
): Promise<ViralVideoGenResult> {
  const forceMock = process.env.VIRAL_COPY_VIDEO_MOCK === 'true';
  if (forceMock || !isDashScopeVideoConfigured()) {
    return generateViralCopyVideoInternal(input);
  }
  const model = resolveDashScopeVideoModelCode(input.videoModelCode);
  return executeWorkflowProviderCall({
    provider: 'dashscope-video',
    modelCode: model,
    modelType: 'video',
    operation: 'workflow_video',
    requestSummary: {
      hasFirstFrame: Boolean(input.firstFrameUrl),
      referenceCount: input.referenceImageUrls?.length ?? 0,
    },
    providerTaskId: (result) => result.taskId,
    execute: (onAttempt) => generateViralCopyVideoInternal(input, onAttempt),
  });
}

async function generateViralCopyVideoInternal(
  input: ViralVideoGenInput,
  onAttempt?: (attempt: ProviderCallAttempt) => void,
): Promise<ViralVideoGenResult> {
  const forceMock = process.env.VIRAL_COPY_VIDEO_MOCK === 'true';
  if (forceMock || !isDashScopeVideoConfigured()) {
    console.warn(
      `[viral_copy] video_gen MOCK model=${input.videoModelCode} configured=${isDashScopeVideoConfigured()} forceMock=${forceMock}`,
    );
    return {
      mock: true,
      model: 'mock',
      taskId: 'mock',
      mode: input.firstFrameUrl || input.preferMode === 'i2v' ? 'i2v' : 't2v',
      url: 'https://images.unsplash.com/photo-1492144534655-ae79c964c9d7?w=800&h=1000&fit=crop',
    };
  }

  const model = resolveDashScopeVideoModelCode(input.videoModelCode);
  const firstFrame =
    input.firstFrameUrl && /^https?:\/\//i.test(input.firstFrameUrl)
      ? input.firstFrameUrl
      : undefined;
  const refs = (input.referenceImageUrls ?? []).filter((u) => /^https?:\/\//i.test(u));
  const lower = model.toLowerCase();

  let mode: DashScopeVideoMode;
  let mediaUrls: string[];

  // Group continuity: previous clip last frame → i2v first_frame
  if (firstFrame) {
    mode = 'i2v';
    mediaUrls = [firstFrame];
  } else if (input.preferMode === 'i2v' && refs[0]) {
    mode = 'i2v';
    mediaUrls = [refs[0]];
  } else if (input.preferMode && input.preferMode !== 'i2v') {
    mode = input.preferMode;
    mediaUrls = mode === 't2v' ? [] : refs;
  } else {
    // Catalog free-mode models are mostly *-t2v; pick r2v/i2v only when model/refs allow
    if (refs.length > 0) {
      if (lower.includes('r2v')) mode = 'r2v';
      else if (lower.includes('i2v')) mode = 'i2v';
      else if (lower.includes('t2v') || lower.includes('happyhorse')) {
        // t2v models: bake ref note into prompt; still t2v
        mode = 't2v';
      } else {
        mode = 'r2v';
      }
    } else {
      mode = inferVideoMode(model, 'text_to_video', 0);
    }
    mediaUrls = mode === 't2v' ? [] : refs;
  }

  // Remap catalog t2v / happyhorse codes to specialized i2v/r2v endpoints when needed
  let submitModel = model;
  if (mode === 'r2v' && !lower.includes('r2v')) {
    const remap = process.env.VIRAL_COPY_R2V_MODEL?.trim() || 'wan2.7-r2v';
    if (lower.includes('wan') || lower.includes('happyhorse') || lower.includes('t2v')) {
      submitModel = remap;
      console.log(`[viral_copy] remap ${model} + refs → ${submitModel} (r2v)`);
    }
  } else if (mode === 'i2v' && !lower.includes('i2v')) {
    // Bridge / first-frame always needs a true i2v model (Wan family)
    submitModel = process.env.VIRAL_COPY_I2V_MODEL?.trim() || 'wan2.7-i2v-2026-04-25';
    console.log(`[viral_copy] remap ${model} + first frame → ${submitModel} (i2v)`);
  }

  const prompt =
    mediaUrls.length > 0 && mode === 't2v'
      ? `${input.prompt}\n\n(Use commercial product ad style; keep subject consistency with provided product/character design.)`
      : firstFrame
        ? `${input.prompt}\n\n(Continue seamlessly from the provided first frame; keep product, character, lighting and camera continuity.)`
        : input.prompt;

  const result = await generateDashScopeVideo(
    {
      model: submitModel,
      prompt,
      mode,
      mediaUrls,
      durationSec: input.durationSec ?? 5,
      resolution: input.resolution ?? '720p',
      aspectRatio: input.aspectRatio ?? '9:16',
      seed: input.seed,
      watermark: false,
      promptExtend: true,
    },
    {
      timeoutMs: Number(process.env.VIRAL_COPY_VIDEO_TIMEOUT_MS ?? process.env.VIDEO_API_TIMEOUT_MS ?? 900_000),
      intervalMs: Number(process.env.VIDEO_API_POLL_INTERVAL_MS ?? 8_000),
      onAttempt,
      requestIdentity: {
        taskId: currentWorkflowProviderContext()?.taskId,
        taskStepId: currentWorkflowProviderContext()?.taskStepId,
        requestKeySuffix: input.requestKeySuffix,
      },
    },
  );

  console.log(
    `[viral_copy] video_gen ok model=${result.model} mode=${mode} task=${result.taskId} firstFrame=${Boolean(firstFrame)}`,
  );

  return {
    url: result.videoUrl,
    model: result.model,
    taskId: result.taskId,
    mode,
    mock: false,
  };
}
