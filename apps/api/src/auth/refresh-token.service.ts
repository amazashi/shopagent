import { randomUUID } from 'node:crypto';
import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

@Injectable()
export class RefreshTokenService implements OnModuleDestroy {
  private readonly redis: Redis;
  private readonly ttlSeconds: number;

  constructor(config: ConfigService) {
    this.redis = new Redis({
      host: config.get<string>('REDIS_HOST', '127.0.0.1'),
      port: Number(config.get<string>('REDIS_PORT', '6379')),
      password: config.get<string>('REDIS_PASSWORD') || undefined,
      maxRetriesPerRequest: 2,
      lazyConnect: true,
    });
    this.redis.on('error', (error) => {
      console.warn(`[redis] ${error.message}`);
    });
    this.ttlSeconds = Number(config.get<string>('REFRESH_TOKEN_TTL_SECONDS', `${7 * 24 * 3600}`));
    void this.redis.connect().catch((error) => {
      console.warn(
        `[redis] initial connect failed, will retry on use: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    });
  }

  private userKey(userId: bigint) {
    return `auth:refresh:user:${userId.toString()}`;
  }

  private tokenKey(token: string) {
    return `auth:refresh:token:${token}`;
  }

  async issue(userId: bigint): Promise<string> {
    const token = randomUUID();
    await this.redis.set(this.tokenKey(token), userId.toString(), 'EX', this.ttlSeconds);
    await this.redis.set(this.userKey(userId), token, 'EX', this.ttlSeconds);
    return token;
  }

  async validate(token: string): Promise<bigint | null> {
    const userId = await this.redis.get(this.tokenKey(token));
    return userId ? BigInt(userId) : null;
  }

  async rotate(userId: bigint, presentedToken: string): Promise<string> {
    const current = await this.redis.get(this.userKey(userId));
    if (!current || current !== presentedToken) {
      return '';
    }
    await this.redis.del(this.tokenKey(presentedToken));
    return this.issue(userId);
  }

  async revoke(userId: bigint) {
    const current = await this.redis.get(this.userKey(userId));
    if (current) {
      await this.redis.del(this.tokenKey(current));
    }
    await this.redis.del(this.userKey(userId));
  }

  async onModuleDestroy() {
    this.redis.disconnect();
  }
}
