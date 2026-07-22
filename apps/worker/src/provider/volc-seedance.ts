/**
 * Volcengine Ark Seedance async video generation.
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

export type VolcSeedanceSubmitInput = {
  model: string;
  prompt: string;
  /** Optional first/reference frame(s) as public http(s) URLs */
  mediaUrls?: string[];
  /** Original video for Seedance 2.0 multimodal editing. */
  videoUrl?: string;
  /** Reference images used by the edit instruction (up to 9). */
  referenceImageUrls?: string[];
  /** Reference videos used by multimodal reference-to-video (up to 3). */
  referenceVideoUrls?: string[];
  /** Reference audios used by multimodal reference-to-video (up to 3). */
  referenceAudioUrls?: string[];
  durationSec?: number;
  resolution?: string;
  aspectRatio?: string;
  seed?: number;
};

export type VolcSeedanceJobResult = {
  status: 'pending' | 'running' | 'succeeded' | 'failed';
  progress?: number;
  videoUrl?: string;
  taskStatus?: string;
  raw?: unknown;
  errorCode?: string;
  errorMessage?: string;
  callAttempts?: ProviderCallAttempt[];
};

export function loadVolcApiKey(): string {
  return (
    process.env.VOLCENGINE_API_KEY?.trim() ||
    process.env.ARK_API_KEY?.trim() ||
    process.env.VOLC_API_KEY?.trim() ||
    ''
  );
}

export function isVolcSeedanceConfigured(): boolean {
  return Boolean(loadVolcApiKey());
}

export function loadVolcApiBase(): string {
  return (
    process.env.VOLCENGINE_BASE_URL?.trim() ||
    process.env.ARK_BASE_URL?.trim() ||
    'https://ark.cn-beijing.volces.com/api/v3'
  ).replace(/\/$/, '');
}

/** Map catalog model codes → upstream Ark model ids. */
export function resolveVolcSeedanceModelCode(modelCode: string): string {
  const code = modelCode.trim();
  const lower = code.toLowerCase();
  if (
    lower === 'doubao-seedance-2.0-fast' ||
    lower === 'seedance-2.0-fast' ||
    lower === 'doubao-seedance-2-0-fast'
  ) {
    return 'doubao-seedance-2-0-fast-260128';
  }
  if (
    lower === 'doubao-seedance-2.0' ||
    lower === 'seedance-2.0' ||
    lower === 'doubao-seedance-2-0' ||
    lower === 'seedance-2-pro'
  ) {
    return 'doubao-seedance-2-0-260128';
  }
  if (lower.includes('seedance') && lower.includes('fast') && !lower.includes('260128')) {
    return process.env.VOLC_SEEDANCE_FAST_MODEL?.trim() || 'doubao-seedance-2-0-fast-260128';
  }
  if (lower.includes('seedance') && !lower.includes('260128') && !lower.includes('i2v')) {
    return process.env.VOLC_SEEDANCE_MODEL?.trim() || 'doubao-seedance-2-0-260128';
  }
  return code;
}

export function looksLikeVolcSeedanceModel(modelCode: string, provider?: string): boolean {
  const p = (provider ?? '').toLowerCase();
  const code = modelCode.toLowerCase();
  if (p === 'volc' || p === 'volcengine' || p === 'ark' || p === 'bytedance') {
    return code.includes('seedance') || code.includes('doubao-seedance');
  }
  return code.includes('seedance') || code.includes('doubao-seedance');
}

function authHeaders(): Record<string, string> {
  return {
    Authorization: `Bearer ${loadVolcApiKey()}`,
    'Content-Type': 'application/json',
  };
}

export function buildVolcSeedanceBody(input: VolcSeedanceSubmitInput): Record<string, unknown> {
  const model = resolveVolcSeedanceModelCode(input.model);
  const content: Array<Record<string, unknown>> = [
    { type: 'text', text: input.prompt },
  ];
  const urls = (input.mediaUrls ?? []).filter((u) => /^https?:\/\//i.test(u));
  for (const url of urls.slice(0, 2)) {
    content.push({ type: 'image_url', image_url: { url } });
  }
  if (input.videoUrl && /^https?:\/\//i.test(input.videoUrl)) {
    content.push({
      type: 'video_url',
      video_url: { url: input.videoUrl },
      role: 'reference_video',
    });
  }
  for (const url of (input.referenceImageUrls ?? [])
    .filter((value) => /^https?:\/\//i.test(value))
    .slice(0, 9)) {
    content.push({
      type: 'image_url',
      image_url: { url },
      role: 'reference_image',
    });
  }
  for (const url of (input.referenceVideoUrls ?? [])
    .filter((value) => /^https?:\/\//i.test(value))
    .slice(0, 3)) {
    content.push({
      type: 'video_url',
      video_url: { url },
      role: 'reference_video',
    });
  }
  for (const url of (input.referenceAudioUrls ?? [])
    .filter((value) => /^https?:\/\//i.test(value))
    .slice(0, 3)) {
    content.push({
      type: 'audio_url',
      audio_url: { url },
      role: 'reference_audio',
    });
  }

  const body: Record<string, unknown> = {
    model,
    content,
  };

  // Optional knobs when supported by endpoint; ignored if upstream rejects
  if (input.durationSec != null && Number.isFinite(input.durationSec)) {
    body.duration = Math.min(15, Math.max(4, Math.round(Number(input.durationSec))));
  }
  if (input.resolution) {
    body.resolution = String(input.resolution).toUpperCase().includes('1080')
      ? '1080p'
      : '720p';
  }
  if (input.aspectRatio) {
    body.ratio = String(input.aspectRatio);
  }
  if (input.seed != null && Number.isFinite(input.seed)) {
    body.seed = Math.floor(Number(input.seed));
  }

  return body;
}

export async function submitVolcSeedance(
  input: VolcSeedanceSubmitInput,
  options?: {
    onAttempt?: (attempt: ProviderCallAttempt) => void;
    requestIdentity?: ProviderSubmitRequestIdentity;
  },
): Promise<{ taskId: string; raw: unknown; callAttempts: ProviderCallAttempt[] }> {
  const key = loadVolcApiKey();
  if (!key) {
    throw new Error('VOLCENGINE_API_KEY is required for Seedance video');
  }

  const body = buildVolcSeedanceBody(input);
  const audit = createProviderSubmitAudit({
    provider: 'volc-seedance',
    model: String(body.model ?? input.model),
    body,
    identity: options?.requestIdentity,
    idempotencyHeaderEnv: 'PROVIDER_IDEMPOTENCY_HEADER_VOLC',
  });
  const url = `${loadVolcApiBase()}/contents/generations/tasks`;
  const callAttempts: ProviderCallAttempt[] = [];
  const response = await fetchWithProviderRetry(
    url,
    {
      method: 'POST',
      headers: applyProviderSubmitAuditHeader(authHeaders(), audit),
      body: JSON.stringify(body),
    },
    {
      timeoutMs: Number(process.env.VIDEO_API_SUBMIT_TIMEOUT_MS ?? 60_000),
      requestSummary: {
        phase: 'submit',
        endpoint: 'contents/generations/tasks',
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
      (payload as { message?: string; error?: { message?: string } }).message ||
      (payload as { error?: { message?: string } }).error?.message ||
      (payload as { code?: string }).code ||
      `HTTP ${response.status}`;
    throw new ProviderHttpStatusError(
      response.status,
      `Volc Seedance submit failed: ${msg}`,
      callAttempts,
    );
  }

  const taskId = String(payload.id ?? payload.task_id ?? '');
  if (!taskId) {
    throw new Error(
      `Volc Seedance submit missing task id: ${JSON.stringify(payload).slice(0, 300)}`,
    );
  }
  return { taskId, raw: payload, callAttempts };
}

export function extractVolcVideoUrl(payload: unknown): string | undefined {
  if (!payload || typeof payload !== 'object') return undefined;
  const root = payload as Record<string, unknown>;
  const content = (root.content as Record<string, unknown> | undefined) ?? {};
  const direct =
    content.video_url ||
    content.url ||
    root.video_url ||
    root.url ||
    (root.output as Record<string, unknown> | undefined)?.video_url;
  if (typeof direct === 'string' && direct.startsWith('http')) return direct;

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

export async function pollVolcSeedanceOnce(
  taskId: string,
  options?: { onAttempt?: (attempt: ProviderCallAttempt) => void },
): Promise<VolcSeedanceJobResult> {
  const url = `${loadVolcApiBase()}/contents/generations/tasks/${encodeURIComponent(taskId)}`;
  const callAttempts: ProviderCallAttempt[] = [];
  const response = await fetchWithProviderRetry(
    url,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${loadVolcApiKey()}`,
      },
    },
    {
      timeoutMs: Number(process.env.VIDEO_API_POLL_TIMEOUT_MS ?? 30_000),
      requestSummary: { phase: 'poll', endpoint: 'contents/generations/tasks/:id' },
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

  const taskStatus = String(payload.status ?? payload.task_status ?? '').toUpperCase();

  if (
    taskStatus === 'SUCCEEDED' ||
    taskStatus === 'SUCCESS' ||
    taskStatus === 'COMPLETED' ||
    taskStatus === 'DONE'
  ) {
    const videoUrl = extractVolcVideoUrl(payload);
    if (!videoUrl) {
      return {
        status: 'failed',
        errorCode: 'PROVIDER_EMPTY',
        errorMessage: 'Volc Seedance succeeded but no video url found',
        taskStatus,
        raw: payload,
        callAttempts,
      };
    }
    return { status: 'succeeded', progress: 100, videoUrl, taskStatus, raw: payload, callAttempts };
  }

  if (
    taskStatus === 'FAILED' ||
    taskStatus === 'CANCELED' ||
    taskStatus === 'CANCELLED' ||
    taskStatus === 'ERROR'
  ) {
    const errObj = (payload.error as Record<string, unknown> | undefined) ?? {};
    const message = String(
      errObj.message ?? payload.message ?? payload.code ?? 'Seedance task failed',
    );
    return {
      status: 'failed',
      errorCode: String(errObj.code ?? payload.code ?? 'PROVIDER_FAILED'),
      errorMessage: message,
      taskStatus,
      raw: payload,
      callAttempts,
    };
  }

  const progressRaw = Number(payload.progress ?? 0);
  return {
    status: taskStatus === 'PENDING' || taskStatus === 'QUEUED' ? 'pending' : 'running',
    progress: Number.isFinite(progressRaw) && progressRaw > 0 ? Math.min(95, progressRaw) : 40,
    taskStatus,
    raw: payload,
    callAttempts,
  };
}

/** Blocking helper for orchestrators / smoke. */
export async function generateVolcSeedance(
  input: VolcSeedanceSubmitInput,
  opts?: {
    timeoutMs?: number;
    intervalMs?: number;
    requestIdentity?: ProviderSubmitRequestIdentity;
  },
): Promise<{ videoUrl: string; taskId: string; model: string; raw?: unknown }> {
  const model = resolveVolcSeedanceModelCode(input.model);
  const { taskId } = await submitVolcSeedance(
    { ...input, model },
    { requestIdentity: opts?.requestIdentity },
  );
  const timeoutMs = opts?.timeoutMs ?? Number(process.env.VIDEO_API_TIMEOUT_MS ?? 900_000);
  const intervalMs = opts?.intervalMs ?? Number(process.env.VIDEO_API_POLL_INTERVAL_MS ?? 8_000);
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const once = await pollVolcSeedanceOnce(taskId);
    if (once.status === 'succeeded' && once.videoUrl) {
      return { videoUrl: once.videoUrl, taskId, model, raw: once.raw };
    }
    if (once.status === 'failed') {
      throw new Error(once.errorMessage ?? `Volc Seedance failed task=${taskId}`);
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error(`Volc Seedance timeout task=${taskId}`);
}
