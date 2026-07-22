import { AsyncLocalStorage } from 'node:async_hooks';
import type { Prisma, PrismaClient } from '@shopagent/database';
import { nextSnowflakeId } from '../id.util';
import {
  providerConcurrency,
  providerConcurrencySummary,
  type ProviderConcurrencyLease,
} from './concurrency';
import type { ProviderCallAttempt } from './types';

export type WorkflowProviderContext = {
  prisma: PrismaClient;
  taskId: bigint;
  taskStepId: bigint;
};

const workflowProviderContext = new AsyncLocalStorage<WorkflowProviderContext>();

export function runWithWorkflowProviderContext<T>(
  context: WorkflowProviderContext,
  operation: () => Promise<T>,
): Promise<T> {
  return workflowProviderContext.run(context, operation);
}

export function currentWorkflowProviderContext(): WorkflowProviderContext | undefined {
  return workflowProviderContext.getStore();
}

function errorCode(error: unknown, attempts: ProviderCallAttempt[] = []): string {
  const code = (error as { code?: unknown } | null)?.code;
  if (typeof code === 'string' && code.startsWith('PROVIDER_')) return code;
  const lastAttempt = attempts.at(-1);
  if (lastAttempt?.errorCode === 'PROVIDER_TIMEOUT') return 'PROVIDER_TIMEOUT';
  if (lastAttempt?.retryable) return 'PROVIDER_UNAVAILABLE';
  if (lastAttempt?.httpStatus && lastAttempt.httpStatus >= 400) return 'PROVIDER_REJECTED';
  return 'PROVIDER_ERROR';
}

async function persistCall(input: {
  context: WorkflowProviderContext;
  provider: string;
  operation: string;
  requestId: string;
  attemptNo?: number;
  status: string;
  latencyMs?: number;
  httpStatus?: number;
  errorCode?: string;
  errorMessage?: string;
  requestSummary?: Record<string, unknown>;
  responseSummary?: Record<string, unknown>;
  providerTaskId?: string;
}) {
  try {
    await input.context.prisma.providerCallLog.create({
      data: {
        id: nextSnowflakeId(),
        taskStepId: input.context.taskStepId,
        provider: input.provider,
        operation: input.operation,
        requestId: input.requestId,
        providerTaskId: input.providerTaskId,
        attemptNo: input.attemptNo ?? 1,
        status: input.status,
        requestSummary: input.requestSummary as Prisma.InputJsonValue | undefined,
        responseSummary: input.responseSummary as Prisma.InputJsonValue | undefined,
        httpStatus: input.httpStatus,
        latencyMs: input.latencyMs,
        errorCode: input.errorCode,
        errorMessage: input.errorMessage,
        createdAt: new Date(),
      },
    });
  } catch (error) {
    console.warn(
      `[workflow-provider] metric write failed task=${input.context.taskId}: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }
}

export async function executeWorkflowProviderCall<T>(input: {
  provider: string;
  modelCode: string;
  modelType: 'image' | 'video';
  operation: 'workflow_image' | 'workflow_video';
  requestSummary?: Record<string, unknown>;
  providerTaskId?: (result: T) => string | undefined;
  execute: (onAttempt: (attempt: ProviderCallAttempt) => void) => Promise<T>;
}): Promise<T> {
  const context = currentWorkflowProviderContext();
  if (!context) return input.execute(() => undefined);

  const startedAt = Date.now();
  const requestId = `wf_${nextSnowflakeId().toString()}`;
  const attempts: ProviderCallAttempt[] = [];
  let lease: ProviderConcurrencyLease | undefined;
  try {
    lease = await providerConcurrency.acquire({
      provider: input.provider,
      modelCode: input.modelCode,
      modelType: input.modelType,
    });
    const result = await input.execute((attempt) => attempts.push(attempt));
    const providerTaskId = input.providerTaskId?.(result);
    for (const attempt of attempts) {
      await persistCall({
        context,
        provider: input.provider,
        operation: 'http',
        requestId,
        providerTaskId,
        attemptNo: attempt.attemptNo,
        status: attempt.status,
        latencyMs: attempt.latencyMs,
        httpStatus: attempt.httpStatus,
        errorCode: attempt.errorCode,
        errorMessage: attempt.errorMessage,
        requestSummary: {
          ...(input.requestSummary ?? {}),
          ...(attempt.requestSummary ?? {}),
        },
        responseSummary: {
          retryable: attempt.retryable,
          retryDelayMs: attempt.retryDelayMs,
        },
      });
    }
    await persistCall({
      context,
      provider: input.provider,
      operation: input.operation,
      requestId,
      providerTaskId,
      status: 'succeeded',
      latencyMs: Date.now() - startedAt,
      requestSummary: {
        ...(input.requestSummary ?? {}),
        modelCode: input.modelCode,
        ...providerConcurrencySummary(lease),
      },
      responseSummary: { httpAttempts: attempts.length },
    });
    return result;
  } catch (error) {
    const errorAttempts = (error as { callAttempts?: unknown } | null)?.callAttempts;
    if (attempts.length === 0 && Array.isArray(errorAttempts)) {
      attempts.push(...(errorAttempts as ProviderCallAttempt[]));
    }
    for (const attempt of attempts) {
      await persistCall({
        context,
        provider: input.provider,
        operation: 'http',
        requestId,
        attemptNo: attempt.attemptNo,
        status: attempt.status,
        latencyMs: attempt.latencyMs,
        httpStatus: attempt.httpStatus,
        errorCode: attempt.errorCode,
        errorMessage: attempt.errorMessage,
        requestSummary: {
          ...(input.requestSummary ?? {}),
          ...(attempt.requestSummary ?? {}),
        },
        responseSummary: {
          retryable: attempt.retryable,
          retryDelayMs: attempt.retryDelayMs,
        },
      });
    }
    await persistCall({
      context,
      provider: input.provider,
      operation: input.operation,
      requestId,
      status: 'failed',
      latencyMs: Date.now() - startedAt,
      errorCode: errorCode(error, attempts),
      errorMessage: error instanceof Error ? error.message : String(error),
      requestSummary: {
        ...(input.requestSummary ?? {}),
        modelCode: input.modelCode,
        ...(lease
          ? {
              ...providerConcurrencySummary(lease),
            }
          : {}),
      },
      responseSummary: { httpAttempts: attempts.length },
    });
    throw error;
  } finally {
    await lease?.release();
  }
}
