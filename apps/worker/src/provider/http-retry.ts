import type { ProviderCallAttempt } from './types';

type RetryOptions = {
  timeoutMs: number;
  requestSummary?: Record<string, unknown>;
  onAttempt?: (attempt: ProviderCallAttempt) => void;
};

function positiveInteger(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

function nonNegativeNumber(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

export function isRetryableHttpStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

function retryAfterMs(response: Response, fallbackMs: number, maxDelayMs: number): number {
  const value = response.headers.get('retry-after')?.trim();
  if (value) {
    const seconds = Number(value);
    if (Number.isFinite(seconds) && seconds >= 0) {
      return Math.min(maxDelayMs, Math.max(0, Math.round(seconds * 1_000)));
    }
    const dateMs = Date.parse(value);
    if (Number.isFinite(dateMs)) {
      return Math.min(maxDelayMs, Math.max(0, dateMs - Date.now()));
    }
  }
  return Math.min(maxDelayMs, fallbackMs);
}

function backoffMs(attemptNo: number, baseDelayMs: number, maxDelayMs: number, jitter: number) {
  const exponential = Math.min(maxDelayMs, baseDelayMs * 2 ** Math.max(0, attemptNo - 1));
  if (jitter === 0) return exponential;
  const factor = 1 - jitter + Math.random() * jitter * 2;
  return Math.max(0, Math.round(exponential * factor));
}

function errorCodeForNetworkError(error: unknown): string {
  const name = error instanceof Error ? error.name : '';
  return name === 'TimeoutError' || name === 'AbortError' ? 'PROVIDER_TIMEOUT' : 'NETWORK_ERROR';
}

export class ProviderHttpRetryError extends Error {
  constructor(
    message: string,
    readonly code: 'PROVIDER_TIMEOUT' | 'PROVIDER_UNAVAILABLE' = 'PROVIDER_UNAVAILABLE',
    readonly cause?: unknown,
    readonly callAttempts: ProviderCallAttempt[] = [],
  ) {
    super(message);
    this.name = 'ProviderHttpRetryError';
  }
}

export class ProviderHttpStatusError extends Error {
  readonly code: 'PROVIDER_UNAVAILABLE' | 'PROVIDER_REJECTED';

  constructor(
    readonly status: number,
    message: string,
    readonly callAttempts: ProviderCallAttempt[] = [],
  ) {
    super(message);
    this.name = 'ProviderHttpStatusError';
    this.code = isRetryableHttpStatus(status) ? 'PROVIDER_UNAVAILABLE' : 'PROVIDER_REJECTED';
  }
}

export async function fetchWithProviderRetry(
  url: string,
  init: RequestInit,
  options: RetryOptions,
): Promise<Response> {
  const maxAttempts = Math.min(
    4,
    positiveInteger(process.env.PROVIDER_HTTP_MAX_ATTEMPTS, 2),
  );
  const baseDelayMs = positiveInteger(process.env.PROVIDER_RETRY_BASE_DELAY_MS, 1_000);
  const maxDelayMs = positiveInteger(process.env.PROVIDER_RETRY_MAX_DELAY_MS, 30_000);
  const jitter = Math.min(
    1,
    nonNegativeNumber(process.env.PROVIDER_RETRY_JITTER_RATIO, 0.2),
  );
  const callAttempts: ProviderCallAttempt[] = [];

  const recordAttempt = (attempt: ProviderCallAttempt) => {
    callAttempts.push(attempt);
    options.onAttempt?.(attempt);
  };

  for (let attemptNo = 1; attemptNo <= maxAttempts; attemptNo += 1) {
    const startedAt = Date.now();
    try {
      const response = await fetch(url, {
        ...init,
        signal: AbortSignal.timeout(options.timeoutMs),
      });
      const retryable = isRetryableHttpStatus(response.status);
      const shouldRetry = retryable && attemptNo < maxAttempts;
      const retryDelayMs = shouldRetry
        ? retryAfterMs(
            response,
            backoffMs(attemptNo, baseDelayMs, maxDelayMs, jitter),
            maxDelayMs,
          )
        : undefined;
      recordAttempt({
        attemptNo,
        status: response.ok ? 'succeeded' : 'failed',
        latencyMs: Date.now() - startedAt,
        retryable,
        httpStatus: response.status,
        errorCode: response.ok ? undefined : `HTTP_${response.status}`,
        errorMessage: response.ok ? undefined : response.statusText || `HTTP ${response.status}`,
        retryDelayMs,
        requestSummary: options.requestSummary,
      });
      if (!shouldRetry) return response;
      await response.body?.cancel().catch(() => undefined);
      if (retryDelayMs && retryDelayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
      }
    } catch (error) {
      const shouldRetry = attemptNo < maxAttempts;
      const retryDelayMs = shouldRetry
        ? backoffMs(attemptNo, baseDelayMs, maxDelayMs, jitter)
        : undefined;
      recordAttempt({
        attemptNo,
        status: 'failed',
        latencyMs: Date.now() - startedAt,
        retryable: true,
        errorCode: errorCodeForNetworkError(error),
        errorMessage: error instanceof Error ? error.message : String(error),
        retryDelayMs,
        requestSummary: options.requestSummary,
      });
      if (!shouldRetry) {
        const attemptErrorCode = errorCodeForNetworkError(error);
        throw new ProviderHttpRetryError(
          error instanceof Error ? error.message : String(error),
          attemptErrorCode === 'PROVIDER_TIMEOUT'
            ? 'PROVIDER_TIMEOUT'
            : 'PROVIDER_UNAVAILABLE',
          error,
          callAttempts,
        );
      }
      if (retryDelayMs && retryDelayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
      }
    }
  }

  throw new ProviderHttpRetryError('Provider request attempts exhausted');
}
