import { createHash, randomUUID } from 'node:crypto';

export type ProviderSubmitRequestIdentity = {
  taskId?: bigint | number | string;
  taskStepId?: bigint | number | string;
  requestKeySuffix?: string;
};

export type ProviderSubmitAudit = {
  requestKey: string;
  bodyFingerprint: string;
  idempotencyHeaderApplied: boolean;
  idempotencyHeaderName?: string;
};

function canonicalValue(value: unknown): unknown {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'bigint') return value.toString();
  if (Array.isArray(value)) {
    return value.map((item) => (item === undefined ? null : canonicalValue(item)));
  }
  if (value instanceof Date) return value.toISOString();
  if (value && typeof value === 'object') {
    const normalized: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const item = (value as Record<string, unknown>)[key];
      if (item === undefined || typeof item === 'function' || typeof item === 'symbol') continue;
      normalized[key] = canonicalValue(item);
    }
    return normalized;
  }
  return null;
}

export function canonicalJson(value: unknown): string {
  return JSON.stringify(canonicalValue(value));
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function identityValue(value: bigint | number | string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const normalized = String(value).trim();
  return normalized || undefined;
}

function loadIdempotencyHeaderName(envName: string): string | undefined {
  const headerName = process.env[envName]?.trim();
  if (!headerName) return undefined;
  if (!/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(headerName)) {
    throw new Error(`Invalid Provider idempotency header name in ${envName}`);
  }
  return headerName;
}

export function createProviderSubmitAudit(input: {
  provider: string;
  model: string;
  body: Record<string, unknown>;
  identity?: ProviderSubmitRequestIdentity;
  idempotencyHeaderEnv: string;
}): ProviderSubmitAudit {
  const bodyFingerprint = sha256(canonicalJson(input.body));
  const taskId = identityValue(input.identity?.taskId);
  const taskStepId = identityValue(input.identity?.taskStepId);
  const requestKeySuffix = input.identity?.requestKeySuffix?.trim() || undefined;
  const hasStableIdentity = Boolean(taskId || taskStepId || requestKeySuffix);
  const requestKeyHash = sha256(
    canonicalJson({
      provider: input.provider,
      model: input.model,
      bodyFingerprint,
      taskId,
      taskStepId,
      requestKeySuffix,
      // Low-level one-off calls without a task identity must not collapse two
      // intentionally identical generations when a Provider header is enabled.
      invocationNonce: hasStableIdentity ? undefined : randomUUID(),
    }),
  );
  const idempotencyHeaderName = loadIdempotencyHeaderName(input.idempotencyHeaderEnv);
  return {
    requestKey: `shopagent_${requestKeyHash}`,
    bodyFingerprint,
    idempotencyHeaderApplied: Boolean(idempotencyHeaderName),
    idempotencyHeaderName,
  };
}

export function applyProviderSubmitAuditHeader(
  headers: Record<string, string>,
  audit: ProviderSubmitAudit,
): Record<string, string> {
  if (audit.idempotencyHeaderName) {
    headers[audit.idempotencyHeaderName] = audit.requestKey;
  }
  return headers;
}

export function providerSubmitAuditSummary(
  audit: ProviderSubmitAudit,
): Record<string, unknown> {
  return {
    requestKey: audit.requestKey,
    bodyFingerprint: audit.bodyFingerprint,
    idempotencyHeaderApplied: audit.idempotencyHeaderApplied,
    ...(audit.idempotencyHeaderName
      ? { idempotencyHeaderName: audit.idempotencyHeaderName }
      : {}),
  };
}
