import type { GenerationTask, Prisma, PrismaClient } from '@shopagent/database';
import { nextSnowflakeId } from '../id.util';

export type WorkflowStepDefinition = {
  stepCode: string;
  label: string;
};

export type WorkflowResumeState<TContext> = {
  context: TContext;
  startIndex: number;
  reusedStepCodes: string[];
  resumedFromTaskId?: string;
};

function asJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function contextFromOutput<TContext>(outputData: unknown): TContext | null {
  if (!outputData || typeof outputData !== 'object' || Array.isArray(outputData)) return null;
  const context = (outputData as { context?: unknown }).context;
  if (!context || typeof context !== 'object' || Array.isArray(context)) return null;
  return context as TContext;
}

export function resolveSuccessfulPrefix(
  steps: WorkflowStepDefinition[],
  previousSteps: Array<{ stepNo: number; stepCode: string; status: string }>,
) {
  let prefix = 0;
  for (let i = 0; i < steps.length; i += 1) {
    const expected = steps[i];
    const previous = previousSteps.find((item) => item.stepNo === i + 1);
    if (
      !previous ||
      previous.status !== 'succeeded' ||
      previous.stepCode !== expected.stepCode
    ) {
      break;
    }
    prefix += 1;
  }
  return prefix;
}

export function throwIfWorkflowTestFailure(stepCode: string) {
  if (process.env.NODE_ENV === 'production') return;
  if (process.env.WORKFLOW_TEST_FAIL_STEP?.trim() === stepCode) {
    throw new Error(`WORKFLOW_TEST_FAIL_STEP:${stepCode}`);
  }
}

export function throwIfWorkflowTestCheckpointFailure(phase: string, completed: number) {
  if (process.env.NODE_ENV === 'production') return;
  const target = process.env.WORKFLOW_TEST_FAIL_GROUP_CHECKPOINT?.trim();
  if (target === `${phase}:${completed}`) {
    throw new Error(`WORKFLOW_TEST_FAIL_GROUP_CHECKPOINT:${target}`);
  }
}

export async function persistWorkflowCheckpoint<TContext>({
  prisma,
  taskId,
  context,
  progress,
  stageLabel,
  stepsDone,
  stepsTotal,
  details,
}: {
  prisma: PrismaClient;
  taskId: bigint;
  context: TContext;
  progress: number;
  stageLabel: string;
  stepsDone: number;
  stepsTotal: number;
  details?: Record<string, unknown>;
}) {
  await prisma.generationTask.update({
    where: { id: taskId },
    data: {
      progress: Math.max(0, Math.min(99, Math.round(progress))),
      outputData: asJson({
        context,
        stage: 'storyboard_loop',
        stageLabel,
        stepsDone,
        stepsTotal,
        ...details,
      }),
      updatedAt: new Date(),
    },
  });
}

/**
 * Restores the last persisted workflow context from a failed/cancelled parent task.
 * Only the consecutive succeeded prefix is reused; the first failed/missing step and
 * every step after it are executed again on the retry task.
 */
export async function prepareWorkflowResume<TContext>({
  prisma,
  task,
  steps,
  initialContext,
  modelCode,
}: {
  prisma: PrismaClient;
  task: Pick<GenerationTask, 'id' | 'parentTaskId'>;
  steps: readonly WorkflowStepDefinition[];
  initialContext: TContext;
  modelCode: string;
}): Promise<WorkflowResumeState<TContext>> {
  if (!task.parentTaskId) {
    return { context: initialContext, startIndex: 0, reusedStepCodes: [] };
  }

  const parent = await prisma.generationTask.findUnique({
    where: { id: task.parentTaskId },
    select: { id: true, outputData: true },
  });
  if (!parent) {
    return { context: initialContext, startIndex: 0, reusedStepCodes: [] };
  }

  const previousSteps = await prisma.taskStep.findMany({
    where: { taskId: parent.id },
    orderBy: { stepNo: 'asc' },
  });
  const startIndex = resolveSuccessfulPrefix([...steps], previousSteps);
  const restoredContext = startIndex > 0 ? contextFromOutput<TContext>(parent.outputData) : null;

  if (startIndex === 0 || !restoredContext) {
    return {
      context: initialContext,
      startIndex: 0,
      reusedStepCodes: [],
      resumedFromTaskId: parent.id.toString(),
    };
  }

  const now = new Date();
  for (let i = 0; i < startIndex; i += 1) {
    const definition = steps[i];
    const previous = previousSteps.find((item) => item.stepNo === i + 1);
    await prisma.taskStep.upsert({
      where: { taskId_stepNo: { taskId: task.id, stepNo: i + 1 } },
      create: {
        id: nextSnowflakeId(),
        taskId: task.id,
        stepNo: i + 1,
        stepCode: definition.stepCode,
        status: 'succeeded',
        inputData: asJson({
          label: definition.label,
          modelCode,
          reused: true,
          resumedFromTaskId: parent.id.toString(),
          previousStepId: previous?.id.toString(),
        }),
        outputData: asJson({
          ok: true,
          reused: true,
          summary: `${definition.label}（复用上次成功结果）`,
          resumedFromTaskId: parent.id.toString(),
          previousStepId: previous?.id.toString(),
        }),
        estimatedPoints: 0n,
        consumedPoints: 0n,
        retryCount: 0,
        maxRetries: 3,
        startedAt: now,
        finishedAt: now,
        createdAt: now,
        updatedAt: now,
      },
      update: {
        status: 'succeeded',
        outputData: asJson({
          ok: true,
          reused: true,
          summary: `${definition.label}（复用上次成功结果）`,
          resumedFromTaskId: parent.id.toString(),
          previousStepId: previous?.id.toString(),
        }),
        errorCode: null,
        errorMessage: null,
        finishedAt: now,
        updatedAt: now,
      },
    });
  }

  return {
    context: restoredContext,
    startIndex,
    reusedStepCodes: steps.slice(0, startIndex).map((item) => item.stepCode),
    resumedFromTaskId: parent.id.toString(),
  };
}
