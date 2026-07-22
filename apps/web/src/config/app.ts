import { env } from './env';

export const appConfig = {
  clientVersion: env.appVersion,
  requestTimeoutMs: 30_000,
  idempotentMethods: new Set(['POST', 'PUT', 'PATCH', 'DELETE']),
} as const;
