import { randomUUID } from 'node:crypto';

export function createRequestId(existing?: string): string {
  return existing?.trim() || randomUUID();
}
