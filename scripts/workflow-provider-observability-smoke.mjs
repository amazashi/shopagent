#!/usr/bin/env node
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { config as loadEnv } from 'dotenv';
import { PrismaClient } from '@shopagent/database';
import { generateViralCopyImage } from '../apps/worker/dist/viral-copy/providers/image-gen.js';
import { generateViralCopyVideo } from '../apps/worker/dist/viral-copy/providers/video-gen.js';
import { providerConcurrency } from '../apps/worker/dist/provider/concurrency.js';
import {
  currentWorkflowProviderContext,
  runWithWorkflowProviderContext,
} from '../apps/worker/dist/provider/workflow-execution.js';

for (const file of [resolve('apps/api/.env')]) {
  if (existsSync(file)) {
    loadEnv({ path: file });
    break;
  }
}

process.env.APILIO_API_KEY = 'workflow-provider-smoke-image';
process.env.APILIO_BASE_URL = 'https://workflow-image-smoke.invalid/v1';
process.env.DASHSCOPE_API_KEY = 'workflow-provider-smoke-video';
process.env.DASHSCOPE_API_BASE = 'https://workflow-video-smoke.invalid';
process.env.PROVIDER_HTTP_MAX_ATTEMPTS = '2';
process.env.PROVIDER_RETRY_BASE_DELAY_MS = '1';
process.env.PROVIDER_RETRY_MAX_DELAY_MS = '1';
process.env.PROVIDER_RETRY_JITTER_RATIO = '0';
process.env.VIDEO_API_POLL_INTERVAL_MS = '1';

const prisma = new PrismaClient();
const baseId = BigInt(Date.now()) * 10_000n + BigInt(process.pid % 10_000);
const imageStepId = baseId;
const videoStepId = baseId + 1n;

try {
  const task = await prisma.generationTask.findFirst({ orderBy: { createdAt: 'desc' } });
  assert.ok(task, 'An existing task is required for workflow Provider smoke');
  const now = new Date();
  for (const [id, stepNo, stepCode] of [
    [imageStepId, 31_001, 'workflow_provider_image_smoke'],
    [videoStepId, 31_002, 'workflow_provider_video_smoke'],
  ]) {
    await prisma.taskStep.create({
      data: {
        id,
        taskId: task.id,
        stepNo,
        stepCode,
        status: 'running',
        estimatedPoints: 0n,
        consumedPoints: 0n,
        retryCount: 0,
        maxRetries: 0,
        startedAt: now,
        createdAt: now,
        updatedAt: now,
      },
    });
  }

  let imageCalls = 0;
  globalThis.fetch = async () => {
    imageCalls += 1;
    if (imageCalls === 1) {
      return new Response(JSON.stringify({ error: { message: 'temporary image failure' } }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(
      JSON.stringify({ data: [{ url: 'https://workflow-image-smoke.invalid/result.png' }] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };
  const imageResult = await runWithWorkflowProviderContext(
    { prisma, taskId: task.id, taskStepId: imageStepId },
    () =>
      generateViralCopyImage({
        kind: 'product_sheet',
        detail: 'workflow Provider image smoke',
        preferredModelCode: 'gpt-image-2',
        logTag: 'workflow_provider_smoke',
      }),
  );
  assert.equal(imageResult.url, 'https://workflow-image-smoke.invalid/result.png');

  const videoCounts = { submit: 0, poll: 0 };
  globalThis.fetch = async (_url, init = {}) => {
    const phase = String(init.method ?? 'GET').toUpperCase() === 'POST' ? 'submit' : 'poll';
    videoCounts[phase] += 1;
    if (videoCounts[phase] === 1) {
      return new Response(JSON.stringify({ message: 'temporary video failure' }), {
        status: phase === 'submit' ? 503 : 429,
        headers: { 'Content-Type': 'application/json', 'Retry-After': '0' },
      });
    }
    return new Response(
      JSON.stringify(
        phase === 'submit'
          ? { output: { task_id: 'workflow-video-task' } }
          : {
              output: {
                task_status: 'SUCCEEDED',
                video_url: 'https://workflow-video-smoke.invalid/result.mp4',
              },
            },
      ),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };
  const videoResult = await runWithWorkflowProviderContext(
    { prisma, taskId: task.id, taskStepId: videoStepId },
    () =>
      generateViralCopyVideo({
        videoModelCode: 'wan2.7-t2v',
        prompt: 'workflow Provider video smoke',
        durationSec: 5,
      }),
  );
  assert.equal(videoResult.url, 'https://workflow-video-smoke.invalid/result.mp4');
  assert.equal(currentWorkflowProviderContext(), undefined);

  const [imageLogs, videoLogs] = await Promise.all([
    prisma.providerCallLog.findMany({ where: { taskStepId: imageStepId } }),
    prisma.providerCallLog.findMany({ where: { taskStepId: videoStepId } }),
  ]);
  assert.equal(imageLogs.filter((item) => item.operation === 'http').length, 2);
  assert.equal(imageLogs.filter((item) => item.operation === 'workflow_image').length, 1);
  assert.equal(videoLogs.filter((item) => item.operation === 'http').length, 4);
  assert.equal(videoLogs.filter((item) => item.operation === 'workflow_video').length, 1);
  assert.equal(new Set(imageLogs.map((item) => item.requestId)).size, 1);
  assert.equal(new Set(videoLogs.map((item) => item.requestId)).size, 1);
  assert.notEqual(imageLogs[0].requestId, videoLogs[0].requestId);
  assert.ok(
    [...imageLogs, ...videoLogs].some(
      (item) => typeof item.requestSummary?.queueWaitMs === 'number',
    ),
  );
  console.log('[PASS] multi-step workflow Provider metrics and concurrency context');
} finally {
  await prisma.providerCallLog.deleteMany({
    where: { taskStepId: { in: [imageStepId, videoStepId] } },
  });
  await prisma.taskStep.deleteMany({ where: { id: { in: [imageStepId, videoStepId] } } });
  await prisma.$disconnect();
  providerConcurrency.close();
}
