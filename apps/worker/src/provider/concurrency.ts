import { randomUUID } from 'node:crypto';
import Redis from 'ioredis';

type SemaphoreWaiter = {
  resolve: (release: () => void) => void;
  reject: (error: Error) => void;
  timer?: NodeJS.Timeout;
};

const ACQUIRE_DISTRIBUTED_SCRIPT = `
local redisTime = redis.call('TIME')
local now = (tonumber(redisTime[1]) * 1000) + math.floor(tonumber(redisTime[2]) / 1000)
local leaseTtlMs = tonumber(ARGV[1])
local limit = tonumber(ARGV[2])
local token = ARGV[3]

redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now)
local count = redis.call('ZCARD', KEYS[1])
if count < limit then
  local expiresAt = now + leaseTtlMs
  redis.call('ZADD', KEYS[1], expiresAt, token)
  redis.call('PEXPIRE', KEYS[1], leaseTtlMs * 2)
  return {1, count + 1, leaseTtlMs}
end

local earliest = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
local retryAfterMs = leaseTtlMs
if earliest[2] then retryAfterMs = math.max(1, tonumber(earliest[2]) - now) end
return {0, count, retryAfterMs}
`;

const RENEW_DISTRIBUTED_SCRIPT = `
local redisTime = redis.call('TIME')
local now = (tonumber(redisTime[1]) * 1000) + math.floor(tonumber(redisTime[2]) / 1000)
local score = redis.call('ZSCORE', KEYS[1], ARGV[1])
local leaseTtlMs = tonumber(ARGV[2])
if score and tonumber(score) > now then
  redis.call('ZADD', KEYS[1], now + leaseTtlMs, ARGV[1])
  redis.call('PEXPIRE', KEYS[1], leaseTtlMs * 2)
  return 1
end
redis.call('ZREM', KEYS[1], ARGV[1])
return 0
`;

const RELEASE_DISTRIBUTED_SCRIPT = `
local removed = redis.call('ZREM', KEYS[1], ARGV[1])
if redis.call('ZCARD', KEYS[1]) == 0 then redis.call('DEL', KEYS[1]) end
return removed
`;

class AsyncSemaphore {
  private active = 0;
  private readonly waiters: SemaphoreWaiter[] = [];

  constructor(readonly limit: number) {}

  acquire(timeoutMs: number): Promise<() => void> {
    if (this.active < this.limit) {
      this.active += 1;
      return Promise.resolve(this.createRelease());
    }

    return new Promise((resolve, reject) => {
      const waiter: SemaphoreWaiter = { resolve, reject };
      waiter.timer = setTimeout(() => {
        const index = this.waiters.indexOf(waiter);
        if (index >= 0) this.waiters.splice(index, 1);
        reject(new ProviderConcurrencyTimeoutError(timeoutMs));
      }, timeoutMs);
      this.waiters.push(waiter);
    });
  }

  private createRelease(): () => void {
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.active = Math.max(0, this.active - 1);
      const waiter = this.waiters.shift();
      if (!waiter) return;
      if (waiter.timer) clearTimeout(waiter.timer);
      this.active += 1;
      waiter.resolve(this.createRelease());
    };
  }
}

function positiveInteger(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

function envSuffix(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

function safeKeyPart(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9:_-]+/g, '_').slice(0, 160) || 'unknown';
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class ProviderConcurrencyTimeoutError extends Error {
  readonly code = 'PROVIDER_CONCURRENCY_TIMEOUT';

  constructor(timeoutMs: number) {
    super(`Timed out waiting ${timeoutMs}ms for a Provider concurrency slot`);
    this.name = 'ProviderConcurrencyTimeoutError';
  }
}

export class ProviderConcurrencyBackendError extends Error {
  readonly code = 'PROVIDER_CONCURRENCY_BACKEND_ERROR';

  constructor(message: string, readonly cause?: unknown) {
    super(message);
    this.name = 'ProviderConcurrencyBackendError';
  }
}

export type ProviderConcurrencyLease = {
  key: string;
  limit: number;
  waitMs: number;
  localWaitMs: number;
  distributedEnabled: boolean;
  distributedAcquired: boolean;
  globalLimit?: number;
  globalWaitMs: number;
  leaseTtlMs?: number;
  release: () => Promise<void>;
};

type DistributedLease = {
  token: string;
  redisKey: string;
  limit: number;
  waitMs: number;
  leaseTtlMs: number;
  renewalTimer: NodeJS.Timeout;
};

export function providerConcurrencySummary(
  lease: ProviderConcurrencyLease,
): Record<string, unknown> {
  return {
    concurrencyKey: lease.key,
    concurrencyLimit: lease.limit,
    queueWaitMs: lease.waitMs,
    localQueueWaitMs: lease.localWaitMs,
    distributedConcurrencyEnabled: lease.distributedEnabled,
    distributedConcurrencyAcquired: lease.distributedAcquired,
    globalQueueWaitMs: lease.globalWaitMs,
    ...(lease.globalLimit != null ? { globalConcurrencyLimit: lease.globalLimit } : {}),
    ...(lease.leaseTtlMs != null ? { globalLeaseTtlMs: lease.leaseTtlMs } : {}),
  };
}

export class ProviderConcurrencyManager {
  private readonly semaphores = new Map<string, AsyncSemaphore>();
  private redis?: Redis;
  private readonly renewalTimers = new Set<NodeJS.Timeout>();
  private lastRedisWarningAt = 0;

  async acquire(input: {
    provider: string;
    modelCode: string;
    modelType: string;
  }): Promise<ProviderConcurrencyLease> {
    const key = `${input.provider.toLowerCase()}:${input.modelCode.toLowerCase()}`;
    const modelLimit = process.env[`PROVIDER_CONCURRENCY_${envSuffix(input.modelCode)}`];
    const typeLimit = process.env[`PROVIDER_CONCURRENCY_${envSuffix(input.modelType)}`];
    const typeDefault = input.modelType.toLowerCase() === 'video' ? 1 : 2;
    const defaultLimit = positiveInteger(process.env.PROVIDER_CONCURRENCY_DEFAULT, typeDefault);
    const limit = positiveInteger(modelLimit ?? typeLimit, defaultLimit);
    const timeoutMs = positiveInteger(
      process.env.PROVIDER_CONCURRENCY_QUEUE_TIMEOUT_MS,
      15 * 60_000,
    );
    let semaphore = this.semaphores.get(key);
    if (!semaphore) {
      semaphore = new AsyncSemaphore(limit);
      this.semaphores.set(key, semaphore);
    }

    const startedAt = Date.now();
    const localRelease = await semaphore.acquire(timeoutMs);
    const localWaitMs = Date.now() - startedAt;
    const distributedEnabled =
      process.env.PROVIDER_DISTRIBUTED_CONCURRENCY_ENABLED !== 'false';
    let distributedLease: DistributedLease | undefined;

    if (distributedEnabled) {
      const remainingMs = Math.max(1, timeoutMs - localWaitMs);
      try {
        distributedLease = await this.acquireDistributed({
          key,
          modelCode: input.modelCode,
          modelType: input.modelType,
          localLimit: semaphore.limit,
          timeoutMs: remainingMs,
        });
      } catch (error) {
        if (error instanceof ProviderConcurrencyTimeoutError) {
          localRelease();
          throw error;
        }
        const failOpen = process.env.PROVIDER_DISTRIBUTED_CONCURRENCY_FAIL_OPEN !== 'false';
        this.warnRedisFailure(error, failOpen);
        if (!failOpen) {
          localRelease();
          throw new ProviderConcurrencyBackendError(
            'Redis unavailable for distributed Provider concurrency',
            error,
          );
        }
      }
    }

    let released = false;
    return {
      key,
      limit: semaphore.limit,
      waitMs: Date.now() - startedAt,
      localWaitMs,
      distributedEnabled,
      distributedAcquired: Boolean(distributedLease),
      globalLimit: distributedLease?.limit,
      globalWaitMs: distributedLease?.waitMs ?? 0,
      leaseTtlMs: distributedLease?.leaseTtlMs,
      release: async () => {
        if (released) return;
        released = true;
        localRelease();
        if (distributedLease) await this.releaseDistributed(distributedLease);
      },
    };
  }

  private async acquireDistributed(input: {
    key: string;
    modelCode: string;
    modelType: string;
    localLimit: number;
    timeoutMs: number;
  }): Promise<DistributedLease> {
    const redis = await this.ensureRedis();
    const modelLimit = process.env[`PROVIDER_GLOBAL_CONCURRENCY_${envSuffix(input.modelCode)}`];
    const typeLimit = process.env[`PROVIDER_GLOBAL_CONCURRENCY_${envSuffix(input.modelType)}`];
    const defaultLimit = positiveInteger(
      process.env.PROVIDER_GLOBAL_CONCURRENCY_DEFAULT,
      input.localLimit,
    );
    const limit = positiveInteger(modelLimit ?? typeLimit, defaultLimit);
    const leaseTtlMs = positiveInteger(
      process.env.PROVIDER_DISTRIBUTED_CONCURRENCY_LEASE_TTL_MS,
      120_000,
    );
    const pollMs = positiveInteger(
      process.env.PROVIDER_DISTRIBUTED_CONCURRENCY_POLL_MS,
      250,
    );
    const redisKey = `shopagent:provider-concurrency:{${safeKeyPart(input.key)}}`;
    const token = randomUUID();
    const startedAt = Date.now();
    const deadline = startedAt + input.timeoutMs;

    while (Date.now() < deadline) {
      const raw = (await redis.eval(
        ACQUIRE_DISTRIBUTED_SCRIPT,
        1,
        redisKey,
        leaseTtlMs,
        limit,
        token,
      )) as [number, number, number];
      if (Number(raw[0]) === 1) {
        const renewalTimer = this.startRenewal({ redisKey, token, leaseTtlMs });
        return {
          token,
          redisKey,
          limit,
          waitMs: Date.now() - startedAt,
          leaseTtlMs,
          renewalTimer,
        };
      }
      const retryAfterMs = Math.max(1, Number(raw[2]));
      await sleep(Math.min(pollMs, retryAfterMs, Math.max(1, deadline - Date.now())));
    }

    throw new ProviderConcurrencyTimeoutError(input.timeoutMs);
  }

  private startRenewal(input: {
    redisKey: string;
    token: string;
    leaseTtlMs: number;
  }): NodeJS.Timeout {
    const intervalMs = Math.max(50, Math.floor(input.leaseTtlMs / 3));
    const timer = setInterval(() => {
      void this.renewDistributed(input).catch((error) => this.warnRedisFailure(error, true));
    }, intervalMs);
    timer.unref();
    this.renewalTimers.add(timer);
    return timer;
  }

  private async renewDistributed(input: {
    redisKey: string;
    token: string;
    leaseTtlMs: number;
  }): Promise<void> {
    if (!this.redis || this.redis.status === 'end') return;
    const renewed = await this.redis.eval(
      RENEW_DISTRIBUTED_SCRIPT,
      1,
      input.redisKey,
      input.token,
      input.leaseTtlMs,
    );
    if (Number(renewed) !== 1) {
      throw new ProviderConcurrencyBackendError('Distributed Provider lease expired before renewal');
    }
  }

  private async releaseDistributed(lease: DistributedLease): Promise<void> {
    clearInterval(lease.renewalTimer);
    this.renewalTimers.delete(lease.renewalTimer);
    if (!this.redis || this.redis.status === 'end') return;
    try {
      await this.redis.eval(RELEASE_DISTRIBUTED_SCRIPT, 1, lease.redisKey, lease.token);
    } catch (error) {
      this.warnRedisFailure(error, true);
    }
  }

  private async ensureRedis(): Promise<Redis> {
    if (!this.redis) {
      this.redis = new Redis({
        host: process.env.REDIS_HOST?.trim() || '127.0.0.1',
        port: Number(process.env.REDIS_PORT ?? 6379),
        password: process.env.REDIS_PASSWORD?.trim() || undefined,
        connectTimeout: positiveInteger(
          process.env.PROVIDER_DISTRIBUTED_CONCURRENCY_REDIS_TIMEOUT_MS,
          3_000,
        ),
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
        lazyConnect: true,
      });
      this.redis.on('error', () => undefined);
    }
    if (this.redis.status === 'wait' || this.redis.status === 'end') {
      await this.redis.connect();
    }
    return this.redis;
  }

  private warnRedisFailure(error: unknown, failOpen: boolean) {
    const now = Date.now();
    if (now - this.lastRedisWarningAt < 30_000) return;
    this.lastRedisWarningAt = now;
    console.warn(
      `[provider-concurrency] Redis unavailable, failOpen=${failOpen}: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }

  close(): void {
    for (const timer of this.renewalTimers) clearInterval(timer);
    this.renewalTimers.clear();
    this.redis?.disconnect();
  }
}

export const providerConcurrency = new ProviderConcurrencyManager();
