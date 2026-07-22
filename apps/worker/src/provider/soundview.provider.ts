import { createHash } from 'node:crypto';
import ObsClient from 'esdk-obs-nodejs';
import type {
  AiProviderAdapter,
  ProviderCallAttempt,
  ProviderPollResult,
  ProviderSubmitInput,
  ProviderSubmitResult,
} from './types';
import { readProviderVideoSource } from './types';

const DEFAULT_BASE_URL = 'https://soundviewai.com/antelope-media';
const FAILED_STATUSES = new Set([-1, 2, 4, 5, 6, 8, 9, 10, 11, 12, 14, 15]);

type SoundViewJob = { remoteTaskId: number };
type SoundViewResult = Record<string, unknown>;

function config() {
  return {
    baseUrl: (process.env.SOUNDVIEW_BASE_URL || DEFAULT_BASE_URL).replace(/\/$/, ''),
    appKey: (process.env.SOUNDVIEW_APP_KEY || process.env.IFLYTEK_API_KEY || '').trim(),
    appSecret: (process.env.SOUNDVIEW_APP_SECRET || process.env.IFLYTEK_API_SECRET || '').trim(),
  };
}

function localTimestamp(date = new Date()): string {
  const part = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}${part(date.getMonth() + 1)}${part(date.getDate())}${part(date.getHours())}${part(date.getMinutes())}${part(date.getSeconds())}`;
}

function languageCode(value: unknown, fallback: string): string {
  if (typeof value !== 'string' || !value.trim()) return fallback;
  const normalized = value.trim().toLowerCase();
  if (['zh', 'zh-cn', 'chinese', 'cn'].includes(normalized)) return 'cn';
  if (['english', 'en-us', 'en-gb'].includes(normalized)) return 'en';
  if (['japanese', 'jp'].includes(normalized)) return 'ja';
  return normalized;
}

function attachAttempts(error: unknown, attempts: ProviderCallAttempt[]): Error {
  const target = error instanceof Error ? error : new Error(String(error));
  Object.assign(target, { callAttempts: attempts });
  return target;
}

export class SoundViewProvider implements AiProviderAdapter {
  readonly name = 'soundview';
  private readonly jobs = new Map<string, SoundViewJob>();

  isConfigured(): boolean {
    const current = config();
    return Boolean(current.appKey && current.appSecret);
  }

  supportsModel(modelCode: string, provider?: string): boolean {
    return provider?.toLowerCase() === 'soundview' || modelCode.toLowerCase().startsWith('soundview-');
  }

  async submit(input: ProviderSubmitInput): Promise<ProviderSubmitResult> {
    if (!this.isConfigured()) {
      throw new Error('SOUNDVIEW_APP_KEY and SOUNDVIEW_APP_SECRET are required');
    }
    const source = readProviderVideoSource(input.input);
    if (!source) throw new Error('SoundView requires a hydrated video source');
    if (!source.bytes.length) throw new Error('SoundView source video is empty');

    const attempts: ProviderCallAttempt[] = [];
    try {
      const fileName = source.fileName.toLowerCase().endsWith('.mp4')
        ? source.fileName
        : `task-${input.taskId}.mp4`;
      const privilege = await this.post(
        '/openapi/v1/file/upload/privilege',
        {
          fileName,
          fileMd5: createHash('md5').update(source.bytes).digest('hex'),
          fileSize: source.bytes.length,
        },
        attempts,
      );
      const fileId = privilege.fileId;
      if (typeof fileId !== 'number' && typeof fileId !== 'string') {
        throw new Error('SoundView upload privilege returned no fileId');
      }
      if (privilege.temporaryAccessKey) {
        await this.uploadToObs(privilege, source.bytes, source.mimeType);
      }
      await this.post('/openapi/v1/file/upload/complete', { fileId }, attempts);

      const isTranslate = input.featureCode === 'translate';
      const body = isTranslate
        ? {
            originalFileS3Id: fileId,
            originalLang: languageCode(input.input.sourceLanguage, 'cn'),
            destLang: languageCode(input.input.targetLanguage, 'en'),
            timbre: 'x5_clone',
            videoName: fileName,
            format: 'mp4',
            needLipSync: input.input.lipSync === true,
          }
        : {
            originalFileS3Id: fileId,
            lang: 'all',
            modelType: 1,
            videoName: fileName,
          };
      const submitted = await this.post(
        isTranslate
          ? '/openapi/v1/video/translate'
          : '/openapi/v1/video/subtitle/remove',
        body,
        attempts,
      );
      const remoteTaskId = Number(submitted.taskId);
      if (!Number.isFinite(remoteTaskId)) {
        throw new Error('SoundView submit returned no taskId');
      }
      const providerTaskId = `soundview_${input.taskId}_${remoteTaskId}`;
      this.jobs.set(providerTaskId, { remoteTaskId });
      return { providerTaskId, callAttempts: attempts };
    } catch (error) {
      throw attachAttempts(error, attempts);
    }
  }

  async poll(providerTaskId: string): Promise<ProviderPollResult> {
    const cached = this.jobs.get(providerTaskId);
    const parsedRemoteTaskId = Number(providerTaskId.split('_').at(-1));
    const job = cached ??
      (Number.isFinite(parsedRemoteTaskId) ? { remoteTaskId: parsedRemoteTaskId } : undefined);
    if (!job) {
      return {
        status: 'failed',
        errorCode: 'PROVIDER_NOT_FOUND',
        errorMessage: 'SoundView job missing from worker runtime',
      };
    }
    const attempts: ProviderCallAttempt[] = [];
    try {
      const info = await this.post(
        '/openapi/v1/video/get',
        { id: job.remoteTaskId },
        attempts,
      );
      const status = Number(info.status);
      const progress = Number(info.process ?? 0);
      if (status === 1) {
        const url = typeof info.destFileTmpUrl === 'string' ? info.destFileTmpUrl : '';
        this.jobs.delete(providerTaskId);
        if (!url) {
          return {
            status: 'failed',
            errorCode: 'PROVIDER_EMPTY_OUTPUT',
            errorMessage: 'SoundView completed without destFileTmpUrl',
            callAttempts: attempts,
          };
        }
        return { status: 'succeeded', progress: 100, outputs: [{ url }], callAttempts: attempts };
      }
      if (FAILED_STATUSES.has(status)) {
        this.jobs.delete(providerTaskId);
        return {
          status: 'failed',
          errorCode: `PROVIDER_SOUNDVIEW_STATUS_${status}`,
          errorMessage: `SoundView task failed with status ${status}`,
          callAttempts: attempts,
        };
      }
      return {
        status: progress > 0 ? 'running' : 'pending',
        progress: Math.max(0, Math.min(99, progress)),
        callAttempts: attempts,
      };
    } catch (error) {
      throw attachAttempts(error, attempts);
    }
  }

  private async post(
    path: string,
    body: Record<string, unknown>,
    attempts: ProviderCallAttempt[],
  ): Promise<SoundViewResult> {
    const current = config();
    const jsonBody = JSON.stringify(body);
    const time = localTimestamp();
    const sign = createHash('md5')
      .update(`${current.appSecret}_${jsonBody}_${time}_${current.appKey}_${current.appSecret}`)
      .digest('hex')
      .toUpperCase();
    const startedAt = Date.now();
    let response: Response | undefined;
    try {
      response = await fetch(`${current.baseUrl}${path}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json; charset=utf-8',
          appKey: current.appKey,
          time,
          sign,
        },
        body: jsonBody,
        signal: AbortSignal.timeout(Number(process.env.SOUNDVIEW_HTTP_TIMEOUT_MS ?? 60_000)),
      });
      const payload = (await response.json()) as {
        code?: number;
        message?: string;
        result?: SoundViewResult;
      };
      if (!response.ok || payload.code !== 0) {
        throw new Error(payload.message || `SoundView HTTP ${response.status}`);
      }
      attempts.push({
        attemptNo: attempts.length + 1,
        status: 'succeeded',
        latencyMs: Date.now() - startedAt,
        retryable: false,
        httpStatus: response.status,
        requestSummary: { endpoint: path },
      });
      return payload.result || {};
    } catch (error) {
      attempts.push({
        attemptNo: attempts.length + 1,
        status: 'failed',
        latencyMs: Date.now() - startedAt,
        retryable: !response || response.status === 429 || response.status >= 500,
        httpStatus: response?.status,
        errorCode: 'PROVIDER_SOUNDVIEW_HTTP',
        errorMessage: error instanceof Error ? error.message : String(error),
        requestSummary: { endpoint: path },
      });
      throw error;
    }
  }

  private async uploadToObs(
    privilege: SoundViewResult,
    bytes: Buffer,
    mimeType: string,
  ): Promise<void> {
    const temporary = privilege.temporaryAccessKey as Record<string, unknown>;
    const accessKey = String(temporary.accessKey ?? temporary.access ?? '');
    const secretKey = String(temporary.secretKey ?? temporary.secret ?? '');
    const securityToken = String(
      temporary.securityToken ?? temporary.securitytoken ?? temporary.security_token ?? '',
    );
    const endpoint = String(privilege.endPoint ?? '').replace(/^https?:\/\//, '');
    const bucket = String(privilege.bucketName ?? '');
    const randomName = String(privilege.randomName ?? '');
    const dirPath = String(privilege.dirPath ?? '').replace(/^\/+|\/+$/g, '');
    if (!accessKey || !secretKey || !securityToken || !endpoint || !bucket || !randomName) {
      throw new Error('SoundView returned incomplete temporary OBS credentials');
    }
    const objectKey = dirPath ? `${dirPath}/${randomName}` : randomName;
    const client = new ObsClient({
      access_key_id: accessKey,
      secret_access_key: secretKey,
      security_token: securityToken,
      server: `https://${endpoint}`,
      timeout: Number(process.env.SOUNDVIEW_OBS_TIMEOUT_MS ?? 180_000),
    });
    try {
      const result = await client.putObject({
        Bucket: bucket,
        Key: objectKey,
        Body: bytes,
        ContentType: mimeType,
      });
      if (result.CommonMsg.Status >= 300) {
        throw new Error(
          `SoundView OBS upload failed: ${result.CommonMsg.Status} ${result.CommonMsg.Code || ''}`,
        );
      }
    } finally {
      client.close();
    }
  }
}
