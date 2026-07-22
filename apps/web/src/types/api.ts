export type BusinessErrorCode =
  | 'AUTH_EXPIRED'
  | 'AUTH_FORBIDDEN'
  | 'INVITATION_REQUIRED'
  | 'RATE_LIMITED'
  | 'INSUFFICIENT_CREDITS'
  | 'MODEL_UNAVAILABLE'
  | 'TASK_NOT_FOUND'
  | 'TASK_QUEUED'
  | 'TASK_FAILED'
  | 'PAYMENT_PENDING'
  | 'PAYMENT_FAILED'
  | 'VALIDATION_ERROR'
  | 'SERVER_ERROR'
  | 'OK';

export interface ApiSuccess<T> {
  code: 'OK';
  message: string;
  data: T;
  requestId: string;
}

export interface ApiFailure {
  code: BusinessErrorCode | string;
  message: string;
  data: null;
  requestId: string;
  retryAfter?: number;
}

export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;

export function isApiSuccess<T>(response: ApiResponse<T>): response is ApiSuccess<T> {
  return response.code === 'OK';
}
