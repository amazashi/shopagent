import { hostname } from 'node:os';
import { randomUUID } from 'node:crypto';
import Redis from 'ioredis';

export class WorkerRuntimeSignals {
  private readonly redis: Redis;
  private readonly workerId: string;
  private readonly key: string;
  private readonly startedAt = new Date().toISOString();
  private timer?: NodeJS.Timeout;
  private state = {
    status: 'starting',
    groupJoinCount: 0,
    rebalanceCount: 0,
    processedCount: 0,
    failedCount: 0,
    consecutiveFailures: 0,
    lastGroupJoinAt: '',
    lastRebalanceAt: '',
    lastMessageAt: '',
    lastSuccessAt: '',
    lastFailureAt: '',
    lastError: '',
  };

  constructor(
    private readonly groupId: string,
    options?: { workerId?: string },
  ) {
    this.workerId = options?.workerId ?? `${hostname()}-${process.pid}-${randomUUID().slice(0, 8)}`;
    this.key = `shopagent:worker-runtime:${this.workerId}`;
    this.redis = new Redis({
      host: process.env.REDIS_HOST?.trim() || '127.0.0.1',
      port: Number(process.env.REDIS_PORT ?? 6379),
      password: process.env.REDIS_PASSWORD?.trim() || undefined,
      lazyConnect: true,
      enableOfflineQueue: false,
      maxRetriesPerRequest: 1,
      connectTimeout: 3_000,
    });
    this.redis.on('error', () => undefined);
  }

  async start() {
    if (process.env.WORKER_RUNTIME_SIGNALS_ENABLED === 'false') return;
    await this.ensureConnected();
    await this.write({ status: 'connecting' });
    const intervalMs = Number(process.env.WORKER_RUNTIME_HEARTBEAT_MS ?? 10_000);
    this.timer = setInterval(() => void this.write(), Math.max(1_000, intervalMs));
    this.timer.unref();
  }

  async connected() { await this.write({ status: 'connected' }); }
  async groupJoined() {
    await this.write({
      status: 'running',
      groupJoinCount: this.state.groupJoinCount + 1,
      lastGroupJoinAt: new Date().toISOString(),
    });
  }
  async rebalancing() {
    await this.write({
      status: 'rebalancing',
      rebalanceCount: this.state.rebalanceCount + 1,
      lastRebalanceAt: new Date().toISOString(),
    });
  }
  async messageStarted() {
    await this.write({ lastMessageAt: new Date().toISOString() });
  }
  async messageFinished(error?: unknown) {
    if (error) {
      await this.write({
        failedCount: this.state.failedCount + 1,
        consecutiveFailures: this.state.consecutiveFailures + 1,
        lastFailureAt: new Date().toISOString(),
        lastError: error instanceof Error ? error.message.slice(0, 500) : String(error).slice(0, 500),
      });
      return;
    }
    await this.write({
      status: 'running',
      processedCount: this.state.processedCount + 1,
      consecutiveFailures: 0,
      lastSuccessAt: new Date().toISOString(),
      lastError: '',
    });
  }
  async crashed(error?: unknown) {
    await this.write({
      status: 'crashed',
      lastFailureAt: new Date().toISOString(),
      lastError: error instanceof Error ? error.message.slice(0, 500) : String(error ?? '').slice(0, 500),
    });
  }

  async close(deleteKey = false) {
    if (this.timer) clearInterval(this.timer);
    if (this.redis.status !== 'end') {
      if (deleteKey) await this.redis.del(this.key).catch(() => undefined);
      this.redis.disconnect();
    }
  }

  private async write(patch?: Partial<typeof this.state>) {
    if (process.env.WORKER_RUNTIME_SIGNALS_ENABLED === 'false') return;
    Object.assign(this.state, patch ?? {});
    await this.ensureConnected();
    const heartbeatAt = new Date().toISOString();
    const ttlSeconds = Math.max(15, Number(process.env.WORKER_RUNTIME_TTL_SECONDS ?? 45));
    await this.redis
      .multi()
      .hset(this.key, {
        workerId: this.workerId,
        host: hostname(),
        pid: String(process.pid),
        groupId: this.groupId,
        startedAt: this.startedAt,
        heartbeatAt,
        ...Object.fromEntries(Object.entries(this.state).map(([key, value]) => [key, String(value)])),
      })
      .expire(this.key, ttlSeconds)
      .exec();
  }

  private async ensureConnected() {
    if (this.redis.status === 'wait' || this.redis.status === 'end') await this.redis.connect();
  }
}
