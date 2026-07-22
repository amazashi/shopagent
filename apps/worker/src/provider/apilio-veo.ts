/**
 * Apilio Veo async video generation.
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

export type ApilioVeoSubmitInput = {
  model: string;
  prompt: string;
  /** Optional reference / first-frame image URLs */
  mediaUrls?: string[];
  enhancePrompt?: boolean;
  durationSec?: number;
  aspectRatio?: string;
};

export type ApilioVeoJobResult = {
  status: 'pending' | 'running' | 'succeeded' | 'failed';
  progress?: number;
  videoUrl?: string;
  taskStatus?: string;
  raw?: unknown;
  errorCode?: string;
  errorMessage?: string;
  callAttempts?: ProviderCallAttempt[];
};

export function loadApilioApiKey(): string {
  return process.env.APILIO_API_KEY?.trim() || '';
}

export function isApilioVeoConfigured(): boolean {
  return Boolean(loadApilioApiKey());
}

/**
 * Normalize base so both `https://api.apilio.ai/v1` and host-only work.
 * Final paths: `{host}/v1/video/generations`
 */
export function loadApilioVideoBase(): string {
  const raw = (
    process.env.APILIO_VIDEO_BASE_URL?.trim() ||
    process.env.APILIO_BASE_URL?.trim() ||
    'https://api.apilio.ai/v1'
  ).replace(/\/$/, '');
  // If already ends with /v1, strip to host root then re-add consistently
  if (raw.endsWith('/v1')) {
    return raw.slice(0, -3).replace(/\/$/, '');
  }
  return raw;
}

export function resolveApilioVeoModelCode(modelCode: string): string {
  const code = modelCode.trim();
  const lower = code.toLowerCase();
  if (lower === 'veo3.1' || lower === 'veo-3.1') return 'veo3.1-fast';
  if (lower.includes('veo3.1-pro') || lower.includes('veo3.1_pro')) return 'veo3.1-pro';
  if (lower.includes('veo3.1-fast') || lower.includes('veo3.1_fast')) return 'veo3.1-fast';
  if (lower.includes('veo3.1')) return code;
  return code;
}

export function looksLikeApilioVeoModel(modelCode: string, provider?: string): boolean {
  const p = (provider ?? '').toLowerCase();
  const code = modelCode.toLowerCase();
  if (p === 'apilio' || p === 'google' || p === 'veo') {
    return code.includes('veo');
  }
  return code.includes('veo3') || code.startsWith('veo');
}

function authHeaders(json = true): Record<string, string> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${loadApilioApiKey()}`,
  };
  if (json) headers['Content-Type'] = 'application/json';
  return headers;
}

export function buildApilioVeoBody(input: ApilioVeoSubmitInput): Record<string, unknown> {
  const model = resolveApilioVeoModelCode(input.model);
  const urls = (input.mediaUrls ?? []).filter((u) => /^https?:\/\//i.test(u));
  const body: Record<string, unknown> = {
    model,
    prompt: input.prompt,
    // Required by Apilio Veo (probe notes)
    enhance_prompt: input.enhancePrompt ?? true,
  };
  if (urls.length > 0) {
    body.images = urls.slice(0, 4);
    body.reference_images = urls.slice(0, 4);
  }
  if (input.durationSec != null && Number.isFinite(input.durationSec)) {
    body.duration = Math.min(8, Math.max(4, Math.round(Number(input.durationSec))));
  }
  if (input.aspectRatio) {
    body.aspect_ratio = String(input.aspectRatio);
  }
  return body;
}

export async function submitApilioVeo(
  input: ApilioVeoSubmitInput,
  options?: {
    onAttempt?: (attempt: ProviderCallAttempt) => void;
    requestIdentity?: ProviderSubmitRequestIdentity;
  },
): Promise<{ taskId: string; raw: unknown; callAttempts: ProviderCallAttempt[] }> {
  const key = loadApilioApiKey();
  if (!key) {
    throw new Error('APILIO_API_KEY is required for Veo video');
  }

  const body = buildApilioVeoBody(input);
  const audit = createProviderSubmitAudit({
    provider: 'apilio-veo',
    model: String(body.model ?? input.model),
    body,
    identity: options?.requestIdentity,
    idempotencyHeaderEnv: 'PROVIDER_IDEMPOTENCY_HEADER_APILIO',
  });
  const url = `${loadApilioVideoBase()}/v1/video/generations`;
  const callAttempts: ProviderCallAttempt[] = [];
  const response = await fetchWithProviderRetry(
    url,
    {
      method: 'POST',
      headers: applyProviderSubmitAuditHeader(authHeaders(true), audit),
      body: JSON.stringify(body),
    },
    {
      timeoutMs: Number(process.env.VIDEO_API_SUBMIT_TIMEOUT_MS ?? 90_000),
      requestSummary: {
        phase: 'submit',
        endpoint: 'video/generations',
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
      `Apilio Veo submit failed: ${msg}`,
      callAttempts,
    );
  }

  const taskId = String(payload.id ?? payload.task_id ?? '');
  if (!taskId) {
    throw new Error(
      `Apilio Veo submit missing id: ${JSON.stringify(payload).slice(0, 300)}`,
    );
  }
  return { taskId, raw: payload, callAttempts };
}

export function extractApilioVideoUrl(payload: unknown): string | undefined {
  if (!payload || typeof payload !== 'object') return undefined;
  const root = payload as Record<string, unknown>;
  const data =
    root.code === 'success' && root.data && typeof root.data === 'object'
      ? (root.data as Record<string, unknown>)
      : root;

  const direct =
    data.video_url ||
    data.url ||
    data.output_url ||
    (data.video as Record<string, unknown> | undefined)?.url ||
    root.video_url ||
    root.url;
  if (typeof direct === 'string' && direct.startsWith('http')) return direct;

  if (Array.isArray(data.outputs)) {
    for (const item of data.outputs) {
      if (item && typeof item === 'object') {
        const u = (item as Record<string, unknown>).url || (item as Record<string, unknown>).video_url;
        if (typeof u === 'string' && u.startsWith('http')) return u;
      }
    }
  }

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

function normalizeApilioState(raw: unknown): string {
  return String(raw ?? '')
    .toLowerCase()
    .replace(/[_-]/g, '');
}

export async function pollApilioVeoOnce(
  taskId: string,
  options?: { onAttempt?: (attempt: ProviderCallAttempt) => void },
): Promise<ApilioVeoJobResult> {
  const url = `${loadApilioVideoBase()}/v1/video/generations/${encodeURIComponent(taskId)}`;
  // GET must not send Content-Type (probe note)
  const callAttempts: ProviderCallAttempt[] = [];
  const response = await fetchWithProviderRetry(
    url,
    { method: 'GET', headers: authHeaders(false) },
    {
      timeoutMs: Number(process.env.VIDEO_API_POLL_TIMEOUT_MS ?? 30_000),
      requestSummary: { phase: 'poll', endpoint: 'video/generations/:id' },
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

  const data =
    payload.code === 'success' && payload.data && typeof payload.data === 'object'
      ? (payload.data as Record<string, unknown>)
      : payload;
  const state = normalizeApilioState(data.status ?? payload.status);

  if (
    state === 'completed' ||
    state === 'succeeded' ||
    state === 'success' ||
    state === 'finished' ||
    state === 'done'
  ) {
    const videoUrl = extractApilioVideoUrl(payload);
    if (!videoUrl) {
      return {
        status: 'failed',
        errorCode: 'PROVIDER_EMPTY',
        errorMessage: 'Apilio Veo succeeded but no video url found',
        taskStatus: state,
        raw: payload,
        callAttempts,
      };
    }
    return { status: 'succeeded', progress: 100, videoUrl, taskStatus: state, raw: payload, callAttempts };
  }

  if (state === 'failed' || state === 'error' || state === 'cancelled' || state === 'failure') {
    return {
      status: 'failed',
      errorCode: String(data.code ?? payload.code ?? 'PROVIDER_FAILED'),
      errorMessage: String(data.message ?? payload.message ?? 'Veo task failed'),
      taskStatus: state,
      raw: payload,
      callAttempts,
    };
  }

  const progressRaw = Number(data.progress ?? payload.progress ?? 0);
  return {
    status: state === 'pending' || state === 'queued' ? 'pending' : 'running',
    progress: Number.isFinite(progressRaw) && progressRaw > 0 ? Math.min(95, progressRaw) : 40,
    taskStatus: state,
    raw: payload,
    callAttempts,
  };
}

export async function generateApilioVeo(
  input: ApilioVeoSubmitInput,
  opts?: {
    timeoutMs?: number;
    intervalMs?: number;
    requestIdentity?: ProviderSubmitRequestIdentity;
  },
): Promise<{ videoUrl: string; taskId: string; model: string; raw?: unknown }> {
  const model = resolveApilioVeoModelCode(input.model);
  const { taskId } = await submitApilioVeo(
    { ...input, model },
    { requestIdentity: opts?.requestIdentity },
  );
  const timeoutMs = opts?.timeoutMs ?? Number(process.env.VIDEO_API_TIMEOUT_MS ?? 900_000);
  const intervalMs = opts?.intervalMs ?? Number(process.env.VIDEO_API_POLL_INTERVAL_MS ?? 10_000);
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const once = await pollApilioVeoOnce(taskId);
    if (once.status === 'succeeded' && once.videoUrl) {
      return { videoUrl: once.videoUrl, taskId, model, raw: once.raw };
    }
    if (once.status === 'failed') {
      throw new Error(once.errorMessage ?? `Apilio Veo failed task=${taskId}`);
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error(`Apilio Veo timeout task=${taskId}`);
}
