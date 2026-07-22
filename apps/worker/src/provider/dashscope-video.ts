/**
 * DashScope async video generation (Wan / HappyHorse).
 * API shape from test/probe_video_matrix.py + VIDEO_API_DEV_SUMMARY.md
 */
import type { ProviderCallAttempt } from './types';
import {
  fetchWithProviderRetry,
  isRetryableHttpStatus,
  ProviderHttpStatusError,
} from './http-retry';
import {
  applyProviderSubmitAuditHeader,
  createProviderSubmitAudit,
  providerSubmitAuditSummary,
  type ProviderSubmitRequestIdentity,
} from './submit-audit';

export type DashScopeVideoMode = 't2v' | 'i2v' | 'r2v' | 'flf' | 'edit';

export type DashScopeVideoSubmitInput = {
  model: string;
  prompt: string;
  mode?: DashScopeVideoMode;
  /** Public/signed http(s) image URLs for i2v/r2v/flf */
  mediaUrls?: string[];
  referenceImageUrls?: string[];
  referenceVideoUrls?: string[];
  referenceAudioUrls?: string[];
  videoUrl?: string;
  durationSec?: number;
  resolution?: string;
  aspectRatio?: string;
  seed?: number;
  watermark?: boolean;
  promptExtend?: boolean;
};

export type DashScopeVideoJobResult = {
  status: 'pending' | 'running' | 'succeeded' | 'failed';
  progress?: number;
  videoUrl?: string;
  taskStatus?: string;
  raw?: unknown;
  errorCode?: string;
  errorMessage?: string;
  callAttempts?: ProviderCallAttempt[];
};

export function loadDashScopeVideoKey(): string {
  return (
    process.env.DASHSCOPE_API_KEY?.trim() ||
    process.env.ALIYUN_DASHSCOPE_API_KEY?.trim() ||
    ''
  );
}

export function isDashScopeVideoConfigured(): boolean {
  return Boolean(loadDashScopeVideoKey());
}

export function loadDashScopeApiBase(): string {
  return (
    process.env.DASHSCOPE_API_BASE?.trim() ||
    process.env.DASHSCOPE_HTTP_BASE?.trim() ||
    'https://dashscope.aliyuncs.com'
  ).replace(/\/$/, '');
}

export function dashScopeInspectionHeader(): string {
  return process.env.DASHSCOPE_DISABLE_INSPECTION === 'true' ? 'disable' : 'enable';
}

/** Map catalog model codes to upstream provider model codes. */
export function resolveDashScopeVideoModelCode(modelCode: string): string {
  const code = modelCode.trim();
  const lower = code.toLowerCase();
  if (lower === 'wan2.7' || lower === 'wan2.7-t2v') return 'wan2.7-t2v';
  if (lower === 'happyhorse-1.1-video-edit') return 'happyhorse-1.0-video-edit';
  if (lower.includes('happyhorse')) return 'happyhorse-1.1-t2v';
  if (lower === 'wan2.7-i2v') return 'wan2.7-i2v-2026-04-25';
  if (lower === 'wan2.7-r2v') return 'wan2.7-r2v';
  if (lower === 'wan2.7-videoedit') return 'wan2.7-videoedit';
  return code;
}

export function inferVideoMode(
  modelCode: string,
  featureCode?: string,
  mediaCount = 0,
): DashScopeVideoMode {
  const code = modelCode.toLowerCase();
  if (code.includes('video-edit') || code.includes('videoedit') || featureCode === 'video_edit') {
    return 'edit';
  }
  if (code.includes('r2v') || featureCode === 'reference_video') return 'r2v';
  if (mediaCount >= 2 && (code.includes('i2v') || featureCode === 'image_to_video')) return 'flf';
  if (code.includes('i2v') || featureCode === 'image_to_video') return 'i2v';
  if (mediaCount >= 1 && (featureCode === 'image_to_video' || featureCode === 'reference_video')) {
    return featureCode === 'reference_video' ? 'r2v' : 'i2v';
  }
  return 't2v';
}

export function resolveDashScopeVideoModelForMode(
  modelCode: string,
  mode: DashScopeVideoMode,
): string {
  const resolved = resolveDashScopeVideoModelCode(modelCode);
  if (mode === 'edit') return resolved;
  if (!resolved.startsWith('wan2.7')) return resolved;
  if (mode === 'r2v') {
    return process.env.DASHSCOPE_WAN_R2V_MODEL?.trim() || 'wan2.7-r2v';
  }
  if (mode === 'i2v' || mode === 'flf') {
    return process.env.DASHSCOPE_WAN_I2V_MODEL?.trim() || 'wan2.7-i2v-2026-04-25';
  }
  return resolved;
}

export function normalizeVideoResolution(input?: string): string {
  const raw = String(input ?? '720p').toLowerCase();
  if (raw.includes('1080') || raw === 'hd' || raw === 'ultra') return '1080P';
  if (raw.includes('480')) return '480P';
  return '720P';
}

export function normalizeAspectRatio(input?: string): string {
  const raw = String(input ?? '16:9');
  if (raw === '9:16' || raw === '1:1' || raw === '16:9') return raw;
  return '16:9';
}

export function clampDuration(modelCode: string, durationSec?: number): number {
  const code = modelCode.toLowerCase();
  let max = 12;
  if (code.includes('wan')) max = 15;
  if (code.includes('happyhorse')) max = 12;
  if (code.includes('veo')) max = 8;
  const d = Number(durationSec ?? process.env.VIDEO_DEFAULT_DURATION_SEC ?? 5);
  if (!Number.isFinite(d)) return 5;
  return Math.min(max, Math.max(3, Math.round(d)));
}

export function buildDashScopeVideoBody(input: DashScopeVideoSubmitInput): Record<string, unknown> {
  const model = resolveDashScopeVideoModelCode(input.model);
  const mode = input.mode ?? 't2v';
  const duration = clampDuration(model, input.durationSec);
  const resolution = normalizeVideoResolution(input.resolution);
  const ratio = normalizeAspectRatio(input.aspectRatio);
  const watermark = input.watermark ?? false;
  const promptExtend = input.promptExtend ?? true;

  const media: Array<{ type: string; url: string; reference_voice?: string }> = [];
  const urls = (input.mediaUrls ?? []).filter((u) => /^https?:\/\//i.test(u));
  if (mode === 'i2v' && urls[0]) {
    media.push({ type: 'first_frame', url: urls[0] });
  } else if (mode === 'flf' && urls[0]) {
    media.push({ type: 'first_frame', url: urls[0] });
    if (urls[1]) media.push({ type: 'last_frame', url: urls[1] });
  } else if (mode === 'r2v') {
    const referenceImages = (input.referenceImageUrls?.length
      ? input.referenceImageUrls
      : urls
    ).filter((url) => /^https?:\/\//i.test(url));
    const referenceVideos = (input.referenceVideoUrls ?? []).filter((url) =>
      /^https?:\/\//i.test(url),
    );
    for (const url of referenceImages) {
      media.push({ type: 'reference_image', url });
    }
    for (const url of referenceVideos) {
      media.push({ type: 'reference_video', url });
    }
    media.splice(5);
    const referenceVoice = (input.referenceAudioUrls ?? []).find((url) =>
      /^https?:\/\//i.test(url),
    );
    if (referenceVoice && media[0]) media[0].reference_voice = referenceVoice;
  } else if (mode === 'edit') {
    if (input.videoUrl && /^https?:\/\//i.test(input.videoUrl)) {
      media.push({ type: 'video', url: input.videoUrl });
    }
    const maxReferenceImages = model.includes('happyhorse') ? 5 : 4;
    for (const url of (input.referenceImageUrls ?? [])
      .filter((value) => /^https?:\/\//i.test(value))
      .slice(0, maxReferenceImages)) {
      media.push({ type: 'reference_image', url });
    }
  }

  const parameters: Record<string, unknown> = mode === 'edit' ? {} : { watermark };

  if (mode === 'edit') {
    parameters.resolution = resolution;
    if (model.startsWith('wan2.7')) {
      parameters.prompt_extend = promptExtend;
      parameters.watermark = watermark;
    }
  } else if (model.startsWith('happyhorse')) {
    parameters.resolution = resolution;
    parameters.ratio = ratio;
    parameters.duration = duration;
  } else if (model.startsWith('wan2.6') || model.includes('wan2.6')) {
    // legacy size style
    parameters.size = ratio === '9:16' ? '720*1280' : ratio === '1:1' ? '960*960' : '1280*720';
  } else {
    // wan2.7*
    parameters.resolution = resolution;
    parameters.duration = duration;
    parameters.prompt_extend = promptExtend;
    if (input.seed != null && Number.isFinite(input.seed)) {
      parameters.seed = Math.floor(Number(input.seed));
    }
  }

  const bodyInput: Record<string, unknown> = {
    prompt: input.prompt,
  };
  if (media.length > 0) {
    bodyInput.media = media;
  }

  return {
    model,
    input: bodyInput,
    parameters,
  };
}

function authHeaders(asyncMode: boolean): Record<string, string> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${loadDashScopeVideoKey()}`,
    'Content-Type': 'application/json',
    'X-DashScope-DataInspection': dashScopeInspectionHeader(),
  };
  if (asyncMode) {
    headers['X-DashScope-Async'] = 'enable';
  }
  return headers;
}

export async function submitDashScopeVideo(
  input: DashScopeVideoSubmitInput,
  options?: {
    onAttempt?: (attempt: ProviderCallAttempt) => void;
    requestIdentity?: ProviderSubmitRequestIdentity;
  },
): Promise<{ taskId: string; raw: unknown; callAttempts: ProviderCallAttempt[] }> {
  const key = loadDashScopeVideoKey();
  if (!key) {
    throw new Error('DASHSCOPE_API_KEY is required for video generation');
  }

  const body = buildDashScopeVideoBody(input);
  const audit = createProviderSubmitAudit({
    provider: 'dashscope-video',
    model: String(body.model ?? input.model),
    body,
    identity: options?.requestIdentity,
    idempotencyHeaderEnv: 'PROVIDER_IDEMPOTENCY_HEADER_DASHSCOPE',
  });
  const url = `${loadDashScopeApiBase()}/api/v1/services/aigc/video-generation/video-synthesis`;
  const callAttempts: ProviderCallAttempt[] = [];
  const response = await fetchWithProviderRetry(
    url,
    {
      method: 'POST',
      headers: applyProviderSubmitAuditHeader(authHeaders(true), audit),
      body: JSON.stringify(body),
    },
    {
      timeoutMs: Number(process.env.VIDEO_API_SUBMIT_TIMEOUT_MS ?? 60_000),
      requestSummary: {
        phase: 'submit',
        endpoint: 'video-synthesis',
        ...providerSubmitAuditSummary(audit),
      },
      onAttempt: (attempt) => {
        callAttempts.push(attempt);
        options?.onAttempt?.(attempt);
      },
    },
  );

  const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    const msg =
      (payload as { message?: string }).message ||
      (payload as { code?: string }).code ||
      `HTTP ${response.status}`;
    throw new ProviderHttpStatusError(
      response.status,
      `DashScope video submit failed: ${msg}`,
      callAttempts,
    );
  }

  const output = (payload.output as Record<string, unknown> | undefined) ?? {};
  const taskId = String(output.task_id ?? payload.task_id ?? '');
  if (!taskId) {
    throw new Error(`DashScope video submit missing task_id: ${JSON.stringify(payload).slice(0, 300)}`);
  }
  return { taskId, raw: payload, callAttempts };
}

export function extractDashScopeVideoUrl(payload: unknown): string | undefined {
  if (!payload || typeof payload !== 'object') return undefined;
  const root = payload as Record<string, unknown>;
  const output = (root.output as Record<string, unknown> | undefined) ?? root;

  const direct =
    output.video_url ||
    output.url ||
    (output.results as Record<string, unknown> | undefined)?.video_url ||
    (output.results as Record<string, unknown> | undefined)?.url;
  if (typeof direct === 'string' && direct.startsWith('http')) return direct;

  // Nested arrays
  const results = output.results;
  if (Array.isArray(results)) {
    for (const item of results) {
      if (item && typeof item === 'object') {
        const u = (item as Record<string, unknown>).url || (item as Record<string, unknown>).video_url;
        if (typeof u === 'string' && u.startsWith('http')) return u;
      }
    }
  }

  // Brute scan short JSON for https mp4
  const text = JSON.stringify(payload);
  const m = text.match(/https:\/\/[^"\\]+\.mp4[^"\\]*/i);
  if (m?.[0]) {
    try {
      return JSON.parse(`"${m[0].replace(/\\u0026/g, '&')}"`);
    } catch {
      return m[0].replace(/\\u0026/g, '&');
    }
  }
  return undefined;
}

export async function pollDashScopeVideoOnce(
  taskId: string,
  options?: { onAttempt?: (attempt: ProviderCallAttempt) => void },
): Promise<DashScopeVideoJobResult> {
  const url = `${loadDashScopeApiBase()}/api/v1/tasks/${encodeURIComponent(taskId)}`;
  const callAttempts: ProviderCallAttempt[] = [];
  const response = await fetchWithProviderRetry(
    url,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${loadDashScopeVideoKey()}`,
        'X-DashScope-DataInspection': dashScopeInspectionHeader(),
      },
    },
    {
      timeoutMs: Number(process.env.VIDEO_API_POLL_TIMEOUT_MS ?? 30_000),
      requestSummary: { phase: 'poll', endpoint: 'tasks' },
      onAttempt: (attempt) => {
        callAttempts.push(attempt);
        options?.onAttempt?.(attempt);
      },
    },
  );
  const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    return {
      status: 'failed',
      errorCode: isRetryableHttpStatus(response.status)
        ? 'PROVIDER_UNAVAILABLE'
        : 'PROVIDER_REJECTED',
      errorMessage:
        (payload as { message?: string }).message || `HTTP ${response.status}`,
      raw: payload,
      callAttempts,
    };
  }

  const output = (payload.output as Record<string, unknown> | undefined) ?? {};
  const taskStatus = String(output.task_status ?? payload.task_status ?? '').toUpperCase();

  if (taskStatus === 'SUCCEEDED' || taskStatus === 'SUCCESS') {
    const videoUrl = extractDashScopeVideoUrl(payload);
    if (!videoUrl) {
      return {
        status: 'failed',
        errorCode: 'PROVIDER_EMPTY',
        errorMessage: 'DashScope succeeded but no video url found',
        taskStatus,
        raw: payload,
        callAttempts,
      };
    }
    return { status: 'succeeded', progress: 100, videoUrl, taskStatus, raw: payload, callAttempts };
  }

  if (taskStatus === 'FAILED' || taskStatus === 'CANCELED' || taskStatus === 'CANCELLED') {
    const message =
      String(output.message ?? output.code ?? payload.message ?? 'video task failed');
    return {
      status: 'failed',
      errorCode: String(output.code ?? 'PROVIDER_FAILED'),
      errorMessage: message,
      taskStatus,
      raw: payload,
      callAttempts,
    };
  }

  // PENDING / RUNNING / UNKNOWN
  const progressRaw = Number(output.progress ?? 0);
  return {
    status: taskStatus === 'PENDING' ? 'pending' : 'running',
    progress: Number.isFinite(progressRaw) && progressRaw > 0 ? Math.min(95, progressRaw) : 40,
    taskStatus,
    raw: payload,
    callAttempts,
  };
}

/** Blocking helper for orchestrators (submit + poll). */
export async function generateDashScopeVideo(
  input: DashScopeVideoSubmitInput,
  opts?: {
    timeoutMs?: number;
    intervalMs?: number;
    onAttempt?: (attempt: ProviderCallAttempt) => void;
    requestIdentity?: ProviderSubmitRequestIdentity;
  },
): Promise<{ videoUrl: string; taskId: string; model: string; raw?: unknown }> {
  const model = resolveDashScopeVideoModelCode(input.model);
  const { taskId } = await submitDashScopeVideo(
    { ...input, model },
    { onAttempt: opts?.onAttempt, requestIdentity: opts?.requestIdentity },
  );
  const timeoutMs = opts?.timeoutMs ?? Number(process.env.VIDEO_API_TIMEOUT_MS ?? 900_000);
  const intervalMs = opts?.intervalMs ?? Number(process.env.VIDEO_API_POLL_INTERVAL_MS ?? 8_000);
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const once = await pollDashScopeVideoOnce(taskId, { onAttempt: opts?.onAttempt });
    if (once.status === 'succeeded' && once.videoUrl) {
      return { videoUrl: once.videoUrl, taskId, model, raw: once.raw };
    }
    if (once.status === 'failed') {
      throw new Error(once.errorMessage ?? `DashScope video failed task=${taskId}`);
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error(`DashScope video timeout task=${taskId}`);
}

export function looksLikeDashScopeVideoModel(modelCode: string, provider?: string): boolean {
  const p = (provider ?? '').toLowerCase();
  const code = modelCode.toLowerCase();
  if (code.includes('image')) return false;
  if (p === 'dashscope' || p === 'aliyun' || p === 'alibaba') {
    return code.includes('wan') || code.includes('happyhorse') || code.includes('t2v') || code.includes('i2v') || code.includes('r2v');
  }
  return (
    code.includes('wan2.') ||
    code.includes('happyhorse') ||
    code.endsWith('-t2v') ||
    code.endsWith('-i2v') ||
    code.endsWith('-r2v')
  );
}
