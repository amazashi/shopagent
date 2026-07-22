import axios, {
  type AxiosInstance,
  type AxiosRequestConfig,
  type InternalAxiosRequestConfig,
} from 'axios';
import { appConfig } from '@/config/app';
import { env } from '@/config/env';
import { authSession } from '@/shared/auth/auth-session';
import { tokenStore } from '@/shared/auth/token-store';
import { ApiError, NetworkError, TimeoutError } from '@/shared/errors/ApiError';
import { createIdempotencyKey, createRequestId } from '@/shared/utils/ids';
import { isApiSuccess, type ApiResponse } from '@/types/api';
import { getHttpLocale } from './locale';

export interface HttpRequestConfig extends AxiosRequestConfig {
  /** Skip Authorization header */
  skipAuth?: boolean;
  /** Force idempotency key on write operations */
  idempotent?: boolean;
  /** Skip automatic token refresh retry */
  skipRefresh?: boolean;
}

const WRITE_METHODS = new Set(['post', 'put', 'patch', 'delete']);

function attachHeaders(config: InternalAxiosRequestConfig): InternalAxiosRequestConfig {
  const headers = config.headers ?? {};
  headers['Accept-Language'] = getHttpLocale();
  headers['X-Request-Id'] = createRequestId();
  headers['X-Client-Version'] = appConfig.clientVersion;

  const method = (config.method ?? 'get').toLowerCase();
  const isWrite = WRITE_METHODS.has(method);
  const idempotent = (config as HttpRequestConfig).idempotent ?? isWrite;

  if (idempotent && isWrite && !headers['X-Idempotency-Key']) {
    headers['X-Idempotency-Key'] = createIdempotencyKey();
  }

  if (!(config as HttpRequestConfig).skipAuth) {
    const token = tokenStore.getAccessToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  config.headers = headers;
  return config;
}

function createHttpClient(): AxiosInstance {
  const instance = axios.create({
    baseURL: env.apiBaseUrl,
    timeout: appConfig.requestTimeoutMs,
    withCredentials: true,
  });

  instance.interceptors.request.use((config) => attachHeaders(config));

  instance.interceptors.response.use(
    async (response) => {
      const payload = response.data as ApiResponse<unknown> | undefined;
      if (payload && typeof payload === 'object' && 'code' in payload) {
        if (!isApiSuccess(payload)) {
          if (payload.code === 'AUTH_EXPIRED') {
            const original = response.config as HttpRequestConfig;
            if (!original.skipRefresh && !original._retry) {
              original._retry = true;
              const token = await authSession.refreshAccessToken();
              if (token) {
                tokenStore.setTokens(token, tokenStore.getRefreshToken());
                return instance(original);
              }
              authSession.onAuthExpired();
            }
          }
          throw ApiError.fromFailure(payload, response.status);
        }
      }
      return response;
    },
    async (error) => {
      if (axios.isCancel(error)) throw error;
      if (error.code === 'ECONNABORTED') throw new TimeoutError();
      if (!error.response) throw new NetworkError(error.message);

      const payload = error.response.data as ApiResponse<unknown> | undefined;
      if (payload && typeof payload === 'object' && 'code' in payload && !isApiSuccess(payload)) {
        if (payload.code === 'AUTH_EXPIRED') {
          const original = error.config as HttpRequestConfig | undefined;
          if (original && !original.skipRefresh && !original._retry) {
            original._retry = true;
            const token = await authSession.refreshAccessToken();
            if (token) {
              tokenStore.setTokens(token, tokenStore.getRefreshToken());
              return instance(original);
            }
            authSession.onAuthExpired();
          }
        }
        throw ApiError.fromFailure(payload, error.response.status);
      }

      throw new NetworkError(error.message);
    },
  );

  return instance;
}

export const http = createHttpClient();

export async function apiGet<T>(url: string, config?: HttpRequestConfig) {
  const response = await http.get<ApiResponse<T>>(url, config);
  const payload = response.data;
  if (!isApiSuccess(payload)) throw ApiError.fromFailure(payload, response.status);
  return payload.data;
}

export async function apiPost<T>(url: string, body?: unknown, config?: HttpRequestConfig) {
  const response = await http.post<ApiResponse<T>>(url, body, { idempotent: true, ...config });
  const payload = response.data;
  if (!isApiSuccess(payload)) throw ApiError.fromFailure(payload, response.status);
  return payload.data;
}

export async function apiPut<T>(url: string, body?: unknown, config?: HttpRequestConfig) {
  const response = await http.put<ApiResponse<T>>(url, body, { idempotent: true, ...config });
  const payload = response.data;
  if (!isApiSuccess(payload)) throw ApiError.fromFailure(payload, response.status);
  return payload.data;
}

export async function apiDelete<T>(url: string, config?: HttpRequestConfig) {
  const response = await http.delete<ApiResponse<T>>(url, { idempotent: true, ...config });
  const payload = response.data;
  if (!isApiSuccess(payload)) throw ApiError.fromFailure(payload, response.status);
  return payload.data;
}

declare module 'axios' {
  export interface AxiosRequestConfig {
    _retry?: boolean;
    skipAuth?: boolean;
    idempotent?: boolean;
    skipRefresh?: boolean;
  }
}
