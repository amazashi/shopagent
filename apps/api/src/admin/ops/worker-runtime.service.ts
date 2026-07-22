import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

type WorkerRuntimeRecord = Record<string, string> & {
  status?: string;
  heartbeatAt?: string;
};

@Injectable()
export class WorkerRuntimeService implements OnModuleDestroy {
  private readonly redis: Redis;

  constructor(config: ConfigService) {
    this.redis = new Redis({
      host: config.get<string>('REDIS_HOST', '127.0.0.1'),
      port: Number(config.get<string>('REDIS_PORT', '6379')),
      password: config.get<string>('REDIS_PASSWORD') || undefined,
      lazyConnect: true,
      enableOfflineQueue: false,
      maxRetriesPerRequest: 1,
      connectTimeout: 3_000,
    });
    this.redis.on('error', () => undefined);
  }

  async status() {
    if (this.redis.status === 'wait' || this.redis.status === 'end') await this.redis.connect();
    const keys: string[] = [];
    let cursor = '0';
    do {
      const [next, batch] = await this.redis.scan(cursor, 'MATCH', 'shopagent:worker-runtime:*', 'COUNT', 100);
      cursor = next;
      keys.push(...batch);
    } while (cursor !== '0');
    const records = (await Promise.all(
      keys.map((key) => this.redis.hgetall(key)),
    )) as WorkerRuntimeRecord[];
    const workers = records.map((item) => ({
      ...item,
      pid: Number(item.pid),
      groupJoinCount: Number(item.groupJoinCount),
      rebalanceCount: Number(item.rebalanceCount),
      processedCount: Number(item.processedCount),
      failedCount: Number(item.failedCount),
      consecutiveFailures: Number(item.consecutiveFailures),
      heartbeatAgeMs: item.heartbeatAt ? Math.max(0, Date.now() - Date.parse(item.heartbeatAt)) : null,
    }));
    const critical = workers.length === 0 || workers.some((item) => item.status === 'crashed');
    const warning = workers.some((item) => item.status === 'rebalancing' || item.consecutiveFailures >= 3);
    return {
      status: critical ? 'critical' : warning ? 'warning' : 'healthy',
      activeWorkers: workers.length,
      workers: workers.sort((a, b) => (b.heartbeatAt ?? '').localeCompare(a.heartbeatAt ?? '')),
    };
  }

  onModuleDestroy() { this.redis.disconnect(); }
}
