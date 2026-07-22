import type { ApiFailure, ApiSuccess } from '@/types/api';
import { createRequestId } from '@/shared/utils/ids';

export function mockOk<T>(data: T, init?: ResponseInit): Response {
  const body: ApiSuccess<T> = {
    code: 'OK',
    message: '',
    data,
    requestId: createRequestId(),
  };
  return Response.json(body, init);
}

export function mockFail(
  code: string,
  message: string,
  status = 400,
  extra?: Partial<ApiFailure>,
): Response {
  const body: ApiFailure = {
    code,
    message,
    data: null,
    requestId: createRequestId(),
    ...extra,
  };
  return Response.json(body, { status });
}

export const API_PREFIX = '/v1';
