import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { RateLimitException } from './rate-limit.exception';

const CONSUME_SCRIPT = `
local userCount = redis.call('INCR', KEYS[1])
if userCount == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[3]) end

local featureCount = 0
if KEYS[2] and KEYS[2] ~= '' then
  featureCount = redis.call('INCR', KEYS[2])
  if featureCount == 1 then redis.call('PEXPIRE', KEYS[2], ARGV[3]) end
end

local scope = ''
local retryMs = 0
if userCount > tonumber(ARGV[1]) then
  scope = 'user'
  retryMs = redis.call('PTTL', KEYS[1])
elseif KEYS[2] and KEYS[2] ~= '' and featureCount > tonumber(ARGV[2]) then
  scope = 'feature'
  retryMs = redis.call('PTTL', KEYS[2])
end

if scope == '' then return {1, userCount, featureCount, 0, ''} end
return {0, userCount, featureCount, retryMs, scope}
`;

type TaskRateLimitOperation = 'quote' | 'create' | 'retry';

type RateLimitResult = [number, number, number, number, string];

function positiveInteger(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

function safeKeyPart(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9_-]+/g, '_').slice(0, 80) || 'unknown';
}

@Injectable()
export class RateLimitService implements OnModuleDestroy {
  private readonly redis: Redis;
  private readonly enabled: boolean;
  private readonly failOpen: boolean;
  private lastFailureWarningAt = 0;

  constructor(private readonly config: ConfigService) {
    this.enabled = config.get<string>('RATE_LIMIT_ENABLED', 'true') !== 'false';
    this.failOpen = config.get<string>('RATE_LIMIT_FAIL_OPEN', 'true') !== 'false';
    this.redis = new Redis({
      host: config.get<string>('REDIS_HOST', '127.0.0.1'),
      port: Number(config.get<string>('REDIS_PORT', '6379')),
      password: config.get<string>('REDIS_PASSWORD') || undefined,
      connectTimeout: 3_000,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      lazyConnect: true,
    });
    this.redis.on('error', () => undefined);
  }

  async consumeTaskOperation(input: {
    operation: TaskRateLimitOperation;
    userId: bigint;
    featureCode: string;
  }): Promise<void> {
    if (!this.enabled) return;
    const operation = input.operation.toUpperCase();
    const defaults = {
      quote: { user: 30, feature: 10 },
      create: { user: 10, feature: 3 },
      retry: { user: 5, feature: 2 },
    }[input.operation];
    const windowSeconds = positiveInteger(
      this.config.get<string>(`RATE_LIMIT_${operation}_WINDOW_SECONDS`) ??
        this.config.get<string>('RATE_LIMIT_WINDOW_SECONDS'),
      60,
    );
    const userLimit = positiveInteger(
      this.config.get<string>(`RATE_LIMIT_${operation}_USER_MAX`),
      defaults.user,
    );
    const featureLimit = positiveInteger(
      this.config.get<string>(`RATE_LIMIT_${operation}_FEATURE_MAX`),
      defaults.feature,
    );

    try {
      await this.consume({
        scope: `task_${input.operation}`,
        userId: input.userId,
        featureCode: input.featureCode,
        userLimit,
        featureLimit,
        windowSeconds,
      });
    } catch (error) {
      if (error instanceof RateLimitException) throw error;
      this.warnRedisFailure(error);
      if (!this.failOpen) throw error;
    }
  }

  async consume(input: {
    scope: string;
    userId: bigint;
    featureCode: string;
    userLimit: number;
    featureLimit: number;
    windowSeconds: number;
  }): Promise<void> {
    if (this.redis.status === 'wait' || this.redis.status === 'end') {
      await this.redis.connect();
    }
    const windowMs = input.windowSeconds * 1_000;
    const slot = Math.floor(Date.now() / windowMs);
    const hashTag = input.userId.toString();
    const scope = safeKeyPart(input.scope);
    const feature = safeKeyPart(input.featureCode);
    const userKey = `shopagent:rate:{${hashTag}}:${scope}:user:${slot}`;
    const featureKey = `shopagent:rate:{${hashTag}}:${scope}:feature:${feature}:${slot}`;
    const raw = (await this.redis.eval(
      CONSUME_SCRIPT,
      2,
      userKey,
      featureKey,
      input.userLimit,
      input.featureLimit,
      windowMs,
    )) as RateLimitResult;

    if (Number(raw[0]) === 1) return;
    const retryAfterSeconds = Math.max(1, Math.ceil(Number(raw[3]) / 1_000));
    const limitScope = raw[4] === 'feature' ? 'feature' : 'user';
    throw new RateLimitException(retryAfterSeconds, limitScope);
  }

  private warnRedisFailure(error: unknown) {
    const now = Date.now();
    if (now - this.lastFailureWarningAt < 30_000) return;
    this.lastFailureWarningAt = now;
    console.warn(
      `[rate-limit] Redis unavailable, failOpen=${this.failOpen}: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }

  async onModuleDestroy() {
    this.redis.disconnect();
  }
}
