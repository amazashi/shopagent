import type { ApiFailure } from '@/types/api';

export class ApiError extends Error {
  readonly code: string;
  readonly requestId: string;
  readonly retryAfter?: number;
  readonly status?: number;

  constructor(params: {
    code: string;
    message: string;
    requestId: string;
    retryAfter?: number;
    status?: number;
  }) {
    super(params.message);
    this.name = 'ApiError';
    this.code = params.code;
    this.requestId = params.requestId;
    this.retryAfter = params.retryAfter;
    this.status = params.status;
  }

  static fromFailure(failure: ApiFailure, status?: number): ApiError {
    return new ApiError({
      code: failure.code,
      message: failure.message,
      requestId: failure.requestId,
      retryAfter: failure.retryAfter,
      status,
    });
  }
}

export class NetworkError extends Error {
  constructor(message = 'Network error') {
    super(message);
    this.name = 'NetworkError';
  }
}

export class TimeoutError extends Error {
  constructor(message = 'Request timeout') {
    super(message);
    this.name = 'TimeoutError';
  }
}
