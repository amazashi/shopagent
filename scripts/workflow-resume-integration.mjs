#!/usr/bin/env node

/**
 * Real API/Kafka/Worker integration for workflow checkpoint resume.
 * Providers are forced to mock, so no billable AI provider call is made.
 * The demo account is charged once only after the retry succeeds; the failed
 * parent task is refunded according to the normal settlement rules.
 */
import { config as loadEnv } from 'dotenv';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { PrismaClient } from '@shopagent/database';
import { Kafka, logLevel } from 'kafkajs';

for (const file of [resolve('apps/api/.env')]) {
  if (existsSync(file)) loadEnv({ path: file, override: false });
}

const baseUrl = (process.env.API_E2E_BASE_URL || 'http://127.0.0.1:5321').replace(/\/$/, '');
const email = process.env.API_SMOKE_EMAIL || 'demo@shopagent.test';
const password = process.env.API_SMOKE_PASSWORD || '123456';
const groupCheckpoint = process.env.RESUME_SMOKE_GROUP_CHECKPOINT?.trim() || '';
const failStep = groupCheckpoint ? '' : process.env.RESUME_SMOKE_FAIL_STEP || 'script_plan';
const workerMain = resolve('apps/worker/dist/main.js');
const outputDir = resolve('test/outputs/core-e2e');
const runId = `resume_integration_${Date.now()}`;
const report = { runId, startedAt: new Date().toISOString(), failStep, groupCheckpoint, checks: [] };
const prisma = new PrismaClient();
let worker = null;

function record(name, ok, detail = {}) {
  report.checks.push({ name, ok, ...detail });
  console.log(`[${ok ? 'PASS' : 'FAIL'}] ${name}${detail.message ? ` — ${detail.message}` : ''}`);
  if (!ok) throw new Error(`${name} failed`);
}

function saveReport() {
  mkdirSync(outputDir, { recursive: true });
  report.finishedAt = new Date().toISOString();
  writeFileSync(join(outputDir, `${runId}.json`), JSON.stringify(report, null, 2));
  writeFileSync(join(outputDir, 'latest-resume-integration.json'), JSON.stringify(report, null, 2));
}

async function api(path, { method = 'GET', token, body, headers } = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(headers || {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(60_000),
  });
  const payload = await response.json().catch(() => ({}));
  return { response, payload };
}

function data(name, result, expectedStatus = 200) {
  const ok = result.response.status === expectedStatus && result.payload?.code === 'OK';
  record(name, ok, { status: result.response.status, code: result.payload?.code });
  return result.payload.data;
}

function taskIdFromPublicId(value) {
  if (!value?.startsWith('task_')) throw new Error(`Invalid task id: ${value}`);
  return BigInt(value.slice('task_'.length));
}

async function pollTask(token, taskId, expectedStatus, timeoutMs = 180_000) {
  const startedAt = Date.now();
  let lastStatus = '';
  while (Date.now() - startedAt < timeoutMs) {
    const result = await api(`/v1/tasks/${taskId}`, { token });
    if (result.response.status !== 200 || result.payload?.code !== 'OK') {
      throw new Error(`poll failed HTTP ${result.response.status}`);
    }
    const task = result.payload.data;
    if (task.status !== lastStatus) {
      console.log(`       ${taskId}: ${task.status} ${task.progress}%`);
      lastStatus = task.status;
    }
    if (task.status === expectedStatus) return task;
    if (['succeeded', 'failed', 'cancelled'].includes(task.status)) {
      throw new Error(`Expected ${expectedStatus}, got ${task.status}: ${task.error?.message || ''}`);
    }
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 1500));
  }
  throw new Error(`Task ${taskId} timed out`);
}

async function startWorker(testFailStep, testGroupCheckpoint) {
  const env = {
    ...process.env,
    NODE_ENV: 'test',
    VIRAL_CREATE_QWEN_MOCK: 'true',
    VIRAL_CREATE_IMAGE_MOCK: 'true',
    VIRAL_COPY_VIDEO_MOCK: 'true',
    VIRAL_CREATE_FFMPEG_MOCK: 'true',
    VIRAL_CREATE_MAX_VIDEO_GROUPS: '1',
    VIRAL_COPY_BRIDGE_I2V: 'false',
    KAFKA_GROUP_ID: `shopagent-resume-integration-${runId}`,
    ...(testFailStep ? { WORKFLOW_TEST_FAIL_STEP: testFailStep } : {}),
    ...(testGroupCheckpoint
      ? { WORKFLOW_TEST_FAIL_GROUP_CHECKPOINT: testGroupCheckpoint }
      : {}),
  };
  const child = spawn(process.execPath, [workerMain], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.on('data', (chunk) => process.stdout.write(`[worker] ${chunk}`));
  child.stderr.on('data', (chunk) => process.stderr.write(`[worker] ${chunk}`));

  await new Promise((resolvePromise, reject) => {
    const timer = setTimeout(() => reject(new Error('Worker start timeout')), 30_000);
    const onData = (chunk) => {
      if (String(chunk).includes('Worker listening')) {
        clearTimeout(timer);
        child.stdout.off('data', onData);
        // The worker logs after subscribe(), just before consumer.run(). A new
        // consumer group needs a short window to join and establish offsets;
        // otherwise an event published immediately here can be treated as part
        // of the initial high watermark when fromBeginning=false.
        setTimeout(resolvePromise, 4000);
      }
    };
    child.stdout.on('data', onData);
    child.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Worker exited during startup (${code})`));
    });
  });
  return child;
}

async function stopWorker() {
  if (!worker || worker.killed) return;
  const child = worker;
  worker = null;
  child.kill();
  await Promise.race([
    new Promise((resolvePromise) => child.once('exit', resolvePromise)),
    new Promise((resolvePromise) => setTimeout(resolvePromise, 5000)),
  ]);
}

async function assertDefaultWorkerStopped() {
  const brokers = (process.env.KAFKA_BROKERS || '127.0.0.1:9094')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  const groupId = process.env.KAFKA_GROUP_ID?.trim() || 'shopagent-worker-image';
  const admin = new Kafka({
    clientId: 'shopagent-resume-integration-guard',
    brokers,
    logLevel: logLevel.NOTHING,
  }).admin();
  await admin.connect();
  try {
    const described = await admin.describeGroups([groupId]);
    const members = described.groups[0]?.members?.length ?? 0;
    if (members > 0) {
      throw new Error(
        `Stop the normal Worker before resume:integration; Kafka group ${groupId} still has ${members} member(s).`,
      );
    }
  } finally {
    await admin.disconnect();
  }
}

async function main() {
  console.log(
    `Workflow resume integration\nfailStep=${failStep || '(none)'} groupCheckpoint=${groupCheckpoint || '(none)'}\n`,
  );
  await prisma.$connect();
  await assertDefaultWorkerStopped();

  const login = await api('/v1/auth/login', { method: 'POST', body: { email, password } });
  const loginData = data('login', login);
  const token = loginData.tokens.accessToken;

  const assetsResult = await api('/v1/assets?pageSize=100', { token });
  const assets = data('list assets', assetsResult);
  const productAssetId =
    process.env.RESUME_SMOKE_PRODUCT_ASSET_ID ||
    assets?.items?.find((item) => item.kind === 'image' && item.status === 'ready')?.id;
  record('product fixture', Boolean(productAssetId), { assetId: productAssetId });

  const before = data('points before', await api('/v1/points/account', { token }));
  report.pointsBefore = before;

  worker = await startWorker(failStep, groupCheckpoint);

  const input = {
    prompt: `Resume integration ${runId}: mock product recommendation video`,
    productAssetIds: [productAssetId],
    disableCharacters: true,
    duration: 5,
    resolution: '720P',
    aspectRatio: '9:16',
    language: 'English',
    region: 'United States',
  };
  const quote = data(
    'quote parent',
    await api('/v1/tasks/quote', {
      method: 'POST',
      token,
      body: { featureCode: 'viral_create', modelCode: 'wan2.7-t2v', input },
    }),
  );
  report.credits = quote.credits;

  const parent = data(
    'create parent',
    await api('/v1/tasks', {
      method: 'POST',
      token,
      headers: { 'x-idempotency-key': `resume-parent-${runId}` },
      body: {
        featureCode: 'viral_create',
        modelCode: 'wan2.7-t2v',
        quoteId: quote.quoteId,
        input,
      },
    }),
    201,
  );
  report.parentTaskId = parent.id;

  const failedParent = await pollTask(token, parent.id, 'failed');
  const expectedFailure = groupCheckpoint || failStep;
  record('parent failed at injected checkpoint', failedParent.error?.message?.includes(expectedFailure), {
    error: failedParent.error,
  });
  await stopWorker();

  const afterFailure = data('points after parent failure', await api('/v1/points/account', { token }));
  record(
    'parent refund',
    Number(afterFailure.available) === Number(before.available) &&
      Number(afterFailure.frozen) === Number(before.frozen),
    { before, afterFailure },
  );

  const retried = data(
    'retry task',
    await api(`/v1/tasks/${parent.id}/retry`, { method: 'POST', token }),
  );
  report.retryTaskId = retried.id;

  const parentTaskBeforeRetry = await prisma.generationTask.findUnique({
    where: { id: taskIdFromPublicId(parent.id) },
    select: { outputData: true },
  });
  const parentCheckpointContext = parentTaskBeforeRetry?.outputData?.context;

  worker = await startWorker(undefined, undefined);
  const succeeded = await pollTask(token, retried.id, 'succeeded');
  record('retry succeeded', succeeded.status === 'succeeded');
  record('retry exposes resume metadata', succeeded.resumedFromTaskId === taskIdFromPublicId(parent.id).toString(), {
    resumedFromTaskId: succeeded.resumedFromTaskId,
    reusedStepCodes: succeeded.reusedStepCodes,
  });

  const parentDbId = taskIdFromPublicId(parent.id);
  const retryDbId = taskIdFromPublicId(retried.id);
  const [parentSteps, retrySteps, retryTaskRecord] = await Promise.all([
    prisma.taskStep.findMany({ where: { taskId: parentDbId }, orderBy: { stepNo: 'asc' } }),
    prisma.taskStep.findMany({ where: { taskId: retryDbId }, orderBy: { stepNo: 'asc' } }),
    prisma.generationTask.findUnique({ where: { id: retryDbId }, select: { outputData: true } }),
  ]);
  const failedIndex = parentSteps.findIndex((step) => step.status === 'failed');
  const expectedFailedStep = groupCheckpoint ? 'storyboard_loop' : failStep;
  record('parent has failed checkpoint', failedIndex >= 0 && parentSteps[failedIndex].stepCode === expectedFailedStep, {
    parentSteps: parentSteps.map((step) => ({ stepNo: step.stepNo, stepCode: step.stepCode, status: step.status })),
  });
  const reused = retrySteps.slice(0, failedIndex).every((step) => {
    const inputData = step.inputData;
    return step.status === 'succeeded' && Boolean(inputData && typeof inputData === 'object' && inputData.reused);
  });
  record('retry reused succeeded prefix', reused && failedIndex > 0, {
    retrySteps: retrySteps.map((step) => ({
      stepNo: step.stepNo,
      stepCode: step.stepCode,
      status: step.status,
      reused: Boolean(step.inputData && typeof step.inputData === 'object' && step.inputData.reused),
    })),
  });

  if (groupCheckpoint) {
    const retryContext = retryTaskRecord?.outputData?.context;
    const parentStoryboardIds = parentCheckpointContext?.storyboardImageAssetIds || [];
    const retryStoryboardIds = retryContext?.storyboardImageAssetIds || [];
    record(
      'group checkpoint preserved completed storyboard assets',
      parentStoryboardIds.length > 0 &&
        retryStoryboardIds.length >= parentStoryboardIds.length &&
        parentStoryboardIds.every((assetId, index) => retryStoryboardIds[index] === assetId),
      { parentStoryboardIds, retryStoryboardIds },
    );
  }

  const afterSuccess = data('points after retry success', await api('/v1/points/account', { token }));
  record(
    'retry settled once',
    Number(afterSuccess.available) === Number(before.available) - Number(quote.credits) &&
      Number(afterSuccess.frozen) === Number(before.frozen),
    { before, afterSuccess, credits: quote.credits },
  );

  const works = data('works list', await api('/v1/works?pageSize=100', { token }));
  record('retry work created', Boolean(works?.items?.some((item) => item.taskId === retried.id)));

  report.status = 'passed';
  saveReport();
  console.log(`\nWorkflow resume integration passed. Report: ${join(outputDir, 'latest-resume-integration.json')}`);
}

main()
  .catch((error) => {
    report.status = 'failed';
    report.error = error instanceof Error ? error.message : String(error);
    saveReport();
    console.error(`\n${report.error}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await stopWorker();
    await prisma.$disconnect();
  });
