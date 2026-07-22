import axios, { type AxiosRequestConfig } from 'axios';
import { adminTokenStore } from '@/shared/auth/token-store';

export class AdminApiError extends Error {
  status: number;
  body: unknown;
  constructor(message: string, status: number, body?: unknown) {
    super(message);
    this.name = 'AdminApiError';
    this.status = status;
    this.body = body;
  }
}

const client = axios.create({
  baseURL: '',
  timeout: 30_000,
});

client.interceptors.request.use((config) => {
  const token = adminTokenStore.getAccessToken();
  if (token) {
    config.headers = config.headers ?? {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

client.interceptors.response.use(
  (res) => res,
  (error) => {
    const status = error.response?.status ?? 0;
    const body = error.response?.data;
    const message =
      (typeof body?.message === 'string' && body.message) ||
      (Array.isArray(body?.message) ? body.message.join(', ') : null) ||
      error.message ||
      'Request failed';
    if (status === 401) {
      adminTokenStore.clear();
      if (!window.location.pathname.startsWith('/login')) {
        window.location.href = `/login?redirect=${encodeURIComponent(window.location.pathname)}`;
      }
    }
    throw new AdminApiError(message, status, body);
  },
);

export async function adminGet<T>(url: string, config?: AxiosRequestConfig) {
  const res = await client.get<T>(url, config);
  return res.data;
}

export async function adminPost<T>(url: string, body?: unknown, config?: AxiosRequestConfig) {
  const res = await client.post<T>(url, body, config);
  return res.data;
}

export async function adminPatch<T>(url: string, body?: unknown, config?: AxiosRequestConfig) {
  const res = await client.patch<T>(url, body, config);
  return res.data;
}

export async function adminDelete<T>(url: string, config?: AxiosRequestConfig) {
  const res = await client.delete<T>(url, config);
  return res.data;
}
