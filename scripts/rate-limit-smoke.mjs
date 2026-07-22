#!/usr/bin/env node
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { ConfigService } from '@nestjs/config';
import { config as loadEnv } from 'dotenv';
import { ApiExceptionFilter } from '../apps/api/dist/common/api-exception.filter.js';
import { RateLimitException } from '../apps/api/dist/rate-limit/rate-limit.exception.js';
import { RateLimitService } from '../apps/api/dist/rate-limit/rate-limit.service.js';

for (const file of [resolve('apps/api/.env')]) {
  if (existsSync(file)) {
    loadEnv({ path: file });
    break;
  }
}

const config = new ConfigService(process.env);
const service = new RateLimitService(config);
const runId = `${Date.now()}_${process.pid}`;
const userId = BigInt(Date.now()) * 10_000n + BigInt(process.pid % 10_000);

try {
  await service.consume({
    scope: `feature_smoke_${runId}`,
    userId,
    featureCode: 'text_to_image',
    userLimit: 10,
    featureLimit: 1,
    windowSeconds: 2,
  });
  await assert.rejects(
    service.consume({
      scope: `feature_smoke_${runId}`,
      userId,
      featureCode: 'text_to_image',
      userLimit: 10,
      featureLimit: 1,
      windowSeconds: 2,
    }),
    (error) =>
      error instanceof RateLimitException &&
      error.limitScope === 'feature' &&
      error.retryAfterSeconds >= 1,
  );

  for (const featureCode of ['one', 'two']) {
    await service.consume({
      scope: `user_smoke_${runId}`,
      userId,
      featureCode,
      userLimit: 2,
      featureLimit: 10,
      windowSeconds: 2,
    });
  }
  await assert.rejects(
    service.consume({
      scope: `user_smoke_${runId}`,
      userId,
      featureCode: 'three',
      userLimit: 2,
      featureLimit: 10,
      windowSeconds: 2,
    }),
    (error) => error instanceof RateLimitException && error.limitScope === 'user',
  );

  const headers = new Map();
  let statusCode;
  let responseBody;
  const response = {
    setHeader(name, value) {
      headers.set(name, value);
    },
    status(value) {
      statusCode = value;
      return this;
    },
    json(value) {
      responseBody = value;
      return this;
    },
  };
  const request = {
    path: '/v1/tasks',
    header() {
      return undefined;
    },
  };
  const host = {
    switchToHttp() {
      return {
        getResponse: () => response,
        getRequest: () => request,
      };
    },
  };
  new ApiExceptionFilter().catch(new RateLimitException(7, 'feature'), host);
  assert.equal(statusCode, 429);
  assert.equal(headers.get('Retry-After'), '7');
  assert.equal(responseBody.code, 'RATE_LIMITED');
  assert.deepEqual(responseBody.data, { retryAfterSeconds: 7, limitScope: 'feature' });

  console.log('[PASS] Redis user/feature rate limits and HTTP 429 Retry-After response');
} finally {
  await service.onModuleDestroy();
}
