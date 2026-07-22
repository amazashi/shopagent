#!/usr/bin/env node

import {
  prepareWorkflowResume,
  resolveSuccessfulPrefix,
} from '../apps/worker/dist/workflow/resume.js';

const steps = [
  { stepCode: 'validate_input', label: 'validate' },
  { stepCode: 'analyze', label: 'analyze' },
  { stepCode: 'generate_image', label: 'image' },
  { stepCode: 'generate_video', label: 'video' },
  { stepCode: 'publish', label: 'publish' },
];

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function main() {
  console.log('Workflow resume smoke\n');

  const prefix = resolveSuccessfulPrefix(steps, [
    { stepNo: 1, stepCode: 'validate_input', status: 'succeeded' },
    { stepNo: 2, stepCode: 'analyze', status: 'succeeded' },
    { stepNo: 3, stepCode: 'generate_image', status: 'succeeded' },
    { stepNo: 4, stepCode: 'generate_video', status: 'failed' },
  ]);
  assert(prefix === 3, `expected prefix=3, got ${prefix}`);
  console.log('[PASS] stops at first failed step');

  const mismatchPrefix = resolveSuccessfulPrefix(steps, [
    { stepNo: 1, stepCode: 'validate_input', status: 'succeeded' },
    { stepNo: 2, stepCode: 'wrong_step', status: 'succeeded' },
    { stepNo: 3, stepCode: 'generate_image', status: 'succeeded' },
  ]);
  assert(mismatchPrefix === 1, `expected mismatch prefix=1, got ${mismatchPrefix}`);
  console.log('[PASS] stops when workflow definition changed');

  const upserts = [];
  const parentSteps = [
    { id: 1001n, stepNo: 1, stepCode: 'validate_input', status: 'succeeded' },
    { id: 1002n, stepNo: 2, stepCode: 'analyze', status: 'succeeded' },
    { id: 1003n, stepNo: 3, stepCode: 'generate_image', status: 'succeeded' },
    { id: 1004n, stepNo: 4, stepCode: 'generate_video', status: 'failed' },
  ];
  const restoredContext = {
    version: 1,
    stage: 'generate_image',
    generatedAssetIds: ['asset_expensive_already_done'],
  };
  const prisma = {
    generationTask: {
      findUnique: async () => ({ id: 100n, outputData: { context: restoredContext } }),
    },
    taskStep: {
      findMany: async () => parentSteps,
      upsert: async (args) => {
        upserts.push(args);
        return args.create;
      },
    },
  };

  const resumed = await prepareWorkflowResume({
    prisma,
    task: { id: 200n, parentTaskId: 100n },
    steps,
    initialContext: { version: 1, stage: 'validate_input', generatedAssetIds: [] },
    modelCode: 'test-model',
  });

  assert(resumed.startIndex === 3, `expected startIndex=3, got ${resumed.startIndex}`);
  assert(resumed.context === restoredContext, 'expected persisted context to be restored');
  assert(upserts.length === 3, `expected 3 reused step rows, got ${upserts.length}`);
  assert(
    upserts.every((item) => item.create.status === 'succeeded'),
    'reused rows must be succeeded',
  );
  assert(
    resumed.reusedStepCodes.join(',') === 'validate_input,analyze,generate_image',
    'unexpected reused step codes',
  );
  console.log('[PASS] restores context and copies succeeded prefix');

  const fresh = await prepareWorkflowResume({
    prisma,
    task: { id: 300n, parentTaskId: null },
    steps,
    initialContext: { version: 1, stage: 'validate_input' },
    modelCode: 'test-model',
  });
  assert(fresh.startIndex === 0 && fresh.reusedStepCodes.length === 0, 'fresh task must start at 0');
  console.log('[PASS] fresh task starts from the first step');

  console.log('\nWorkflow resume smoke passed.');
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
