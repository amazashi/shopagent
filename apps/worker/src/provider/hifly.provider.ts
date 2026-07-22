import { fetchWithProviderRetry } from './http-retry';
import type {
  AiProviderAdapter,
  ProviderCallAttempt,
  ProviderPollResult,
  ProviderSubmitInput,
  ProviderSubmitResult,
} from './types';

type HiflyResponse = {
  code?: number;
  message?: string;
  task_id?: string;
  request_id?: string;
  status?: number;
  video_Url?: string;
  video_url?: string;
  duration?: number;
  avatar?: string;
  voice?: string;
  demo_url?: string;
};

const HIFLY_TASK_PREFIX = 'hifly:video:';
const SUBTITLE_KEYS = [
  'st_show',
  'st_font_name',
  'st_font_size',
  'st_primary_color',
  'st_outline_color',
  'st_width',
  'st_height',
  'st_pos_x',
  'st_pos_y',
] as const;

class HiflyProviderError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly callAttempts: ProviderCallAttempt[],
  ) {
    super(message);
    this.name = 'HiflyProviderError';
  }
}

function config() {
  return {
    apiKey: process.env.HIFLY_API_KEY?.trim() ?? '',
    baseUrl: (process.env.HIFLY_BASE_URL?.trim() || 'https://hfw-api.hifly.cc').replace(
      /\/$/,
      '',
    ),
    timeoutMs: Number(process.env.HIFLY_HTTP_TIMEOUT_MS ?? 60_000),
    aigcFlag: Number(process.env.HIFLY_AIGC_FLAG ?? 0),
  };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function requiredString(value: unknown, field: string): string {
  if (typeof value === 'string' && value.trim()) return value.trim();
  throw new Error(`${field} is required for HiFly digital human`);
}

function providerResourceId(value: unknown, field: 'avatar' | 'voice'): string {
  const raw = requiredString(value, field);
  const prefixes = [`hifly-${field}:`, `hifly:${field}:`];
  const remote = prefixes.reduce(
    (current, prefix) => (current.startsWith(prefix) ? current.slice(prefix.length) : current),
    raw,
  );
  if (remote.startsWith('asset_')) {
    throw new Error(
      `${field} must be a completed HiFly resource, not an uploaded platform asset`,
    );
  }
  return remote;
}

function optionalNonNegativeInteger(value: unknown): number | undefined {
  if (value == null || value === '') return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed) : undefined;
}

function subtitlePayload(input: Record<string, unknown>): Record<string, unknown> {
  if (input.subtitlesEnabled !== true) return {};
  const exact = asRecord(input.hiflySubtitle) ?? {};
  const generic = asRecord(input.subtitleStyle) ?? {};
  const position = asRecord(generic.position) ?? {};
  const result: Record<string, unknown> = { st_show: 1 };

  for (const key of SUBTITLE_KEYS) {
    const value = exact[key];
    if (value !== undefined && value !== null && value !== '') result[key] = value;
  }

  if (result.st_font_name == null && typeof generic.font === 'string') {
    result.st_font_name = generic.font;
  }
  if (result.st_font_size == null) {
    const size = optionalNonNegativeInteger(generic.size);
    if (size !== undefined) result.st_font_size = size;
  }
  if (result.st_primary_color == null && typeof generic.fontColor === 'string') {
    result.st_primary_color = generic.fontColor;
  }
  if (result.st_outline_color == null && typeof generic.strokeColor === 'string') {
    result.st_outline_color = generic.strokeColor;
  }
  if (result.st_width == null) {
    const width = optionalNonNegativeInteger(generic.width);
    if (width !== undefined) result.st_width = width;
  }
  if (result.st_height == null) {
    const height = optionalNonNegativeInteger(generic.height);
    if (height !== undefined) result.st_height = height;
  }
  if (result.st_pos_x == null) {
    const x = optionalNonNegativeInteger(position.x);
    if (x !== undefined) result.st_pos_x = x;
  }
  if (result.st_pos_y == null) {
    const y = optionalNonNegativeInteger(position.y);
    if (y !== undefined) result.st_pos_y = y;
  }

  return result;
}

function markBusinessFailure(
  attempts: ProviderCallAttempt[],
  code: string,
  message: string,
) {
  const last = attempts.at(-1);
  if (!last) return;
  last.status = 'failed';
  last.retryable = false;
  last.errorCode = code;
  last.errorMessage = message;
}

export class HiflyProvider implements AiProviderAdapter {
  readonly name = 'hifly';

  isConfigured(): boolean {
    return Boolean(config().apiKey);
  }

  supportsModel(modelCode: string, provider?: string): boolean {
    return provider?.toLowerCase() === 'hifly' || modelCode.toLowerCase().includes('hifly');
  }

  async submit(input: ProviderSubmitInput): Promise<ProviderSubmitResult> {
    if (!this.isConfigured()) throw new Error('HIFLY_API_KEY is required for HiFly');

    if (input.featureCode === 'avatar_create' || input.featureCode === 'voice_clone') {
      return this.submitTraining(input);
    }

    const avatar = providerResourceId(input.input.avatarId ?? input.input.avatar, 'avatar');
    const title = String(input.input.title ?? `ShopAgent ${input.taskId.toString().slice(-8)}`)
      .trim()
      .slice(0, 20);
    const isAudioMode =
      input.input.mode === 'audio' ||
      typeof input.input.audioAssetId === 'string' ||
      typeof input.input.__audioUrl === 'string';
    const current = config();
    const common: Record<string, unknown> = {
      title: title || 'ShopAgent',
      avatar,
      aigc_flag: Number.isFinite(current.aigcFlag) ? current.aigcFlag : 0,
    };
    const videoStartMsec = optionalNonNegativeInteger(input.input.video_start_msec);
    if (videoStartMsec !== undefined) common.video_start_msec = videoStartMsec;

    const path = isAudioMode
      ? '/api/v2/hifly/video/create_by_audio'
      : '/api/v2/hifly/video/create_by_tts';
    const body = isAudioMode
      ? {
          ...common,
          audio_url: requiredString(input.input.__audioUrl, 'audioAssetId'),
        }
      : {
          ...common,
          text: requiredString(input.input.script ?? input.input.text, 'script'),
          voice: providerResourceId(
            input.input.voiceId ?? input.input.voice,
            'voice',
          ),
          ...subtitlePayload(input.input),
        };

    const { payload, attempts } = await this.request('POST', path, body, {
      mode: isAudioMode ? 'audio' : 'text',
    });
    const remoteTaskId = typeof payload.task_id === 'string' ? payload.task_id.trim() : '';
    if (!remoteTaskId) {
      markBusinessFailure(attempts, 'PROVIDER_EMPTY_TASK_ID', 'HiFly returned no task_id');
      throw new HiflyProviderError(
        'HiFly submit returned no task_id',
        'PROVIDER_EMPTY_TASK_ID',
        attempts,
      );
    }
    return {
      providerTaskId: `${HIFLY_TASK_PREFIX}${remoteTaskId}`,
      callAttempts: attempts,
    };
  }

  async poll(providerTaskId: string): Promise<ProviderPollResult> {
    const parsed = this.parseProviderTaskId(providerTaskId);
    const remoteTaskId = parsed.taskId;
    if (!remoteTaskId) {
      return {
        status: 'failed',
        errorCode: 'PROVIDER_NOT_FOUND',
        errorMessage: 'HiFly provider task id is missing',
      };
    }

    const query = new URLSearchParams({ task_id: remoteTaskId }).toString();
    const taskPath =
      parsed.kind === 'avatar'
        ? '/api/v2/hifly/avatar/task'
        : parsed.kind === 'voice'
          ? '/api/v2/hifly/voice/task'
          : '/api/v2/hifly/video/task';
    const { payload, attempts } = await this.request(
      'GET',
      `${taskPath}?${query}`,
      undefined,
      { operation: 'poll', resourceType: parsed.kind },
    );
    const status = Number(payload.status);
    if (status === 1) {
      return { status: 'pending', progress: 10, callAttempts: attempts };
    }
    if (status === 2) {
      return { status: 'running', progress: 60, callAttempts: attempts };
    }
    if (status === 3) {
      if (parsed.kind === 'avatar' || parsed.kind === 'voice') {
        const resourceId =
          parsed.kind === 'avatar'
            ? typeof payload.avatar === 'string'
              ? payload.avatar.trim()
              : ''
            : typeof payload.voice === 'string'
              ? payload.voice.trim()
              : '';
        if (!resourceId) {
          return {
            status: 'failed',
            errorCode: 'PROVIDER_EMPTY_RESOURCE',
            errorMessage: `HiFly completed without ${parsed.kind} id`,
            callAttempts: attempts,
          };
        }
        return {
          status: 'succeeded',
          progress: 100,
          outputs: [
            {
              url: typeof payload.demo_url === 'string' ? payload.demo_url : '',
              resourceType: parsed.kind,
              resourceId,
            },
          ],
          callAttempts: attempts,
        };
      }
      const url =
        typeof payload.video_Url === 'string'
          ? payload.video_Url
          : typeof payload.video_url === 'string'
            ? payload.video_url
            : '';
      if (!url) {
        return {
          status: 'failed',
          errorCode: 'PROVIDER_EMPTY_OUTPUT',
          errorMessage: 'HiFly completed without video URL',
          callAttempts: attempts,
        };
      }
      return {
        status: 'succeeded',
        progress: 100,
        outputs: [{ url }],
        callAttempts: attempts,
      };
    }
    if (status === 4) {
      return {
        status: 'failed',
        errorCode: 'PROVIDER_HIFLY_FAILED',
        errorMessage: payload.message || `HiFly ${parsed.kind} task failed`,
        callAttempts: attempts,
      };
    }
    return {
      status: 'failed',
      errorCode: 'PROVIDER_HIFLY_UNKNOWN_STATUS',
      errorMessage: `HiFly returned unknown task status: ${String(payload.status)}`,
      callAttempts: attempts,
    };
  }

  private async submitTraining(
    input: ProviderSubmitInput,
  ): Promise<ProviderSubmitResult> {
    const title = requiredString(input.input.name ?? input.input.title, 'name').slice(0, 20);
    const sourceUrl = requiredString(input.input.__sourceUrl, 'training asset');
    const mimeType = requiredString(input.input.__sourceMimeType, 'training mime type');
    const current = config();
    let kind: 'avatar' | 'voice';
    let path: string;
    let body: Record<string, unknown>;

    if (input.featureCode === 'voice_clone') {
      kind = 'voice';
      path = '/api/v2/hifly/voice/create';
      body = {
        title,
        voice_type: 8,
        audio_url: sourceUrl,
        ...(typeof input.input.languages === 'string' && input.input.languages.trim()
          ? { languages: input.input.languages.trim() }
          : {}),
      };
    } else if (mimeType.startsWith('image/')) {
      kind = 'avatar';
      path = '/api/v2/hifly/avatar/create_by_image';
      body = {
        title,
        image_url: sourceUrl,
        model: Number(process.env.HIFLY_IMAGE_AVATAR_MODEL ?? 2),
        aigc_flag: Number.isFinite(current.aigcFlag) ? current.aigcFlag : 0,
      };
    } else if (mimeType.startsWith('video/')) {
      kind = 'avatar';
      path = '/api/v2/hifly/avatar/create_by_video';
      body = {
        title,
        video_url: sourceUrl,
        aigc_flag: Number.isFinite(current.aigcFlag) ? current.aigcFlag : 0,
      };
    } else {
      throw new Error(`Unsupported HiFly avatar training mime type: ${mimeType}`);
    }

    const { payload, attempts } = await this.request('POST', path, body, {
      operation: 'train',
      resourceType: kind,
      sourceMimeType: mimeType,
    });
    const remoteTaskId = typeof payload.task_id === 'string' ? payload.task_id.trim() : '';
    if (!remoteTaskId) {
      markBusinessFailure(attempts, 'PROVIDER_EMPTY_TASK_ID', 'HiFly returned no task_id');
      throw new HiflyProviderError(
        'HiFly training submit returned no task_id',
        'PROVIDER_EMPTY_TASK_ID',
        attempts,
      );
    }
    return {
      providerTaskId: `hifly:${kind}:${remoteTaskId}`,
      callAttempts: attempts,
    };
  }

  private parseProviderTaskId(providerTaskId: string): {
    kind: 'video' | 'avatar' | 'voice';
    taskId: string;
  } {
    for (const kind of ['video', 'avatar', 'voice'] as const) {
      const prefix = `hifly:${kind}:`;
      if (providerTaskId.startsWith(prefix)) {
        return { kind, taskId: providerTaskId.slice(prefix.length) };
      }
    }
    if (providerTaskId.startsWith('hifly:')) {
      return { kind: 'video', taskId: providerTaskId.slice('hifly:'.length) };
    }
    return { kind: 'video', taskId: providerTaskId };
  }

  private async request(
    method: 'GET' | 'POST',
    path: string,
    body?: Record<string, unknown>,
    summary: Record<string, unknown> = {},
  ): Promise<{ payload: HiflyResponse; attempts: ProviderCallAttempt[] }> {
    const current = config();
    const attempts: ProviderCallAttempt[] = [];
    const response = await fetchWithProviderRetry(
      `${current.baseUrl}${path}`,
      {
        method,
        headers: {
          authorization: `Bearer ${current.apiKey}`,
          accept: 'application/json',
          ...(body ? { 'content-type': 'application/json; charset=utf-8' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      },
      {
        timeoutMs: current.timeoutMs,
        requestSummary: { endpoint: path.split('?')[0], ...summary },
        onAttempt: (attempt) => attempts.push(attempt),
      },
    );

    const raw = await response.text();
    let payload: HiflyResponse = {};
    try {
      const parsed = JSON.parse(raw) as unknown;
      payload = asRecord(parsed) ? (parsed as HiflyResponse) : { message: String(parsed) };
    } catch {
      payload = { message: raw.slice(0, 500) };
    }

    if (!response.ok) {
      const code = response.status === 401 || response.status === 403
        ? 'PROVIDER_AUTH_FAILED'
        : response.status === 429 || response.status >= 500
          ? 'PROVIDER_UNAVAILABLE'
          : 'PROVIDER_REJECTED';
      const message = payload.message || `HiFly HTTP ${response.status}`;
      markBusinessFailure(attempts, code, message);
      throw new HiflyProviderError(message, code, attempts);
    }
    if (payload.code !== 0) {
      const code = `PROVIDER_HIFLY_CODE_${String(payload.code ?? 'UNKNOWN')}`;
      const message = payload.message || `HiFly business error ${String(payload.code)}`;
      markBusinessFailure(attempts, code, message);
      throw new HiflyProviderError(message, code, attempts);
    }
    return { payload, attempts };
  }
}
