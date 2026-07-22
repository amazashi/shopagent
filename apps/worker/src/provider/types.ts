export type ProviderJobStatus = 'pending' | 'running' | 'succeeded' | 'failed';

export type ProviderSubmitInput = {
  taskId: bigint;
  taskStepId?: bigint;
  featureCode: string;
  modelCode: string;
  provider: string;
  providerModelCode?: string;
  input: Record<string, unknown>;
};

export type ProviderImageReference = {
  bytes: Buffer;
  mimeType: string;
  url: string;
};

export type ProviderVideoSource = {
  bytes: Buffer;
  mimeType: string;
  fileName: string;
};

export function readProviderVideoSource(
  input: Record<string, unknown>,
): ProviderVideoSource | null {
  const value = input.__videoSource;
  if (!value || typeof value !== 'object') return null;
  const candidate = value as Partial<ProviderVideoSource>;
  if (
    !Buffer.isBuffer(candidate.bytes) ||
    typeof candidate.mimeType !== 'string' ||
    typeof candidate.fileName !== 'string'
  ) {
    return null;
  }
  return candidate as ProviderVideoSource;
}

export function readProviderImageReferences(
  input: Record<string, unknown>,
): ProviderImageReference[] {
  const value = input.__imageReferences;
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is ProviderImageReference => {
    if (!item || typeof item !== 'object') return false;
    const candidate = item as Partial<ProviderImageReference>;
    return (
      Buffer.isBuffer(candidate.bytes) &&
      typeof candidate.mimeType === 'string' &&
      typeof candidate.url === 'string'
    );
  });
}

export type ProviderSubmitResult = {
  providerTaskId: string;
  callAttempts?: ProviderCallAttempt[];
};

export type ProviderOutput = {
  url: string;
  assetId?: string;
  resourceType?: 'avatar' | 'voice';
  resourceId?: string;
};

export type ProviderCallAttempt = {
  attemptNo: number;
  status: 'succeeded' | 'failed';
  latencyMs: number;
  retryable: boolean;
  httpStatus?: number;
  errorCode?: string;
  errorMessage?: string;
  retryDelayMs?: number;
  requestSummary?: Record<string, unknown>;
};

export type ProviderPollResult = {
  status: ProviderJobStatus;
  progress?: number;
  outputs?: ProviderOutput[];
  errorCode?: string;
  errorMessage?: string;
  callAttempts?: ProviderCallAttempt[];
};

export interface AiProviderAdapter {
  readonly name: string;
  submit(input: ProviderSubmitInput): Promise<ProviderSubmitResult>;
  poll(providerTaskId: string): Promise<ProviderPollResult>;
  cancel?(providerTaskId: string): Promise<void>;
}

export type ProviderCallLogInput = {
  taskStepId?: bigint;
  taskId: bigint;
  provider: string;
  operation: 'submit' | 'poll' | 'http' | 'cancel';
  providerTaskId?: string;
  attemptNo?: number;
  status: string;
  latencyMs?: number;
  httpStatus?: number;
  errorCode?: string;
  errorMessage?: string;
  requestSummary?: Record<string, unknown>;
  responseSummary?: Record<string, unknown>;
};
