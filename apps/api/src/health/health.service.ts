import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { Kafka } from 'kafkajs';
import mysql from 'mysql2/promise';

export type DependencyStatus = {
  ok: boolean;
  latencyMs?: number;
  error?: string;
};

export type ReadinessReport = {
  ok: boolean;
  checks: {
    mysql: DependencyStatus;
    redis: DependencyStatus;
    kafka: DependencyStatus;
  };
};

@Injectable()
export class HealthService {
  constructor(private readonly config: ConfigService) {}

  async checkReadiness(): Promise<ReadinessReport> {
    const [mysqlStatus, redisStatus, kafkaStatus] = await Promise.all([
      this.checkMysql(),
      this.checkRedis(),
      this.checkKafka(),
    ]);

    return {
      ok: mysqlStatus.ok && redisStatus.ok && kafkaStatus.ok,
      checks: {
        mysql: mysqlStatus,
        redis: redisStatus,
        kafka: kafkaStatus,
      },
    };
  }

  private async checkMysql(): Promise<DependencyStatus> {
    const started = Date.now();
    try {
      const connection = await mysql.createConnection({
        host: this.config.get<string>('MYSQL_HOST', '127.0.0.1'),
        port: Number(this.config.get<string>('MYSQL_PORT', '3306')),
        user: this.config.get<string>('MYSQL_USER', 'shopagent'),
        password: this.config.get<string>('MYSQL_PASSWORD', 'shopagent'),
        database: this.config.get<string>('MYSQL_DATABASE', 'shopagent'),
        connectTimeout: 5000,
      });
      await connection.query('SELECT 1');
      await connection.end();
      return { ok: true, latencyMs: Date.now() - started };
    } catch (error) {
      return {
        ok: false,
        latencyMs: Date.now() - started,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  private async checkRedis(): Promise<DependencyStatus> {
    const started = Date.now();
    const redis = new Redis({
      host: this.config.get<string>('REDIS_HOST', '127.0.0.1'),
      port: Number(this.config.get<string>('REDIS_PORT', '6379')),
      password: this.config.get<string>('REDIS_PASSWORD') || undefined,
      connectTimeout: 5000,
      maxRetriesPerRequest: 1,
      lazyConnect: true,
    });

    try {
      await redis.connect();
      const pong = await redis.ping();
      await redis.quit();
      if (pong !== 'PONG') {
        return { ok: false, error: `Unexpected PING response: ${pong}` };
      }
      return { ok: true, latencyMs: Date.now() - started };
    } catch (error) {
      redis.disconnect();
      return {
        ok: false,
        latencyMs: Date.now() - started,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  private async checkKafka(): Promise<DependencyStatus> {
    const started = Date.now();
    const brokers = this.config
      .get<string>('KAFKA_BROKERS', '127.0.0.1:9094')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);

    const kafka = new Kafka({
      clientId: 'shopagent-health',
      brokers,
      connectionTimeout: 5000,
      requestTimeout: 5000,
    });

    const admin = kafka.admin();
    try {
      await admin.connect();
      await admin.listTopics();
      await admin.disconnect();
      return { ok: true, latencyMs: Date.now() - started };
    } catch (error) {
      try {
        await admin.disconnect();
      } catch {
        // ignore disconnect errors
      }
      return {
        ok: false,
        latencyMs: Date.now() - started,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }
}
