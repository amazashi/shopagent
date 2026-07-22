import type { GenerationTask as DbTask } from '@shopagent/database';
import type { GenerationTask } from './tasks.types';

const RESULT_PREVIEW =
  'https://images.unsplash.com/photo-1612872087720-bb876e2e67d1?w=500&h=800&fit=crop';

export function toTaskPublicId(id: bigint): string {
  return `task_${id.toString()}`;
}

export function parseTaskPublicId(publicId: string): bigint | null {
  if (!publicId.startsWith('task_')) return null;
  try {
    return BigInt(publicId.slice('task_'.length));
  } catch {
    return null;
  }
}

export function toGenerationTask(
  task: DbTask,
  featureCode: string,
): GenerationTask {
  const outputData = task.outputData as
    | {
        assetIds?: string[];
        previewUrl?: string;
        imageUrls?: string[];
        stage?: string;
        stageLabel?: string;
        stepsTotal?: number;
        stepsDone?: number;
        resumedFromTaskId?: string;
        reusedStepCodes?: string[];
      }
    | null;
  return {
    id: toTaskPublicId(task.id),
    type: featureCode as GenerationTask['type'],
    status: task.status as GenerationTask['status'],
    progress: task.progress,
    stage: outputData?.stage,
    stageLabel: outputData?.stageLabel,
    stepsTotal: outputData?.stepsTotal,
    stepsDone: outputData?.stepsDone,
    resumedFromTaskId: outputData?.resumedFromTaskId,
    reusedStepCodes: outputData?.reusedStepCodes,
    creditReserved: Number(task.frozenPoints),
    creditConsumed: task.consumedPoints > 0 ? Number(task.consumedPoints) : undefined,
    output:
      outputData?.assetIds || outputData?.previewUrl || outputData?.imageUrls
        ? {
            assetIds: outputData.assetIds ?? [],
            previewUrl: outputData.previewUrl,
            imageUrls: outputData.imageUrls,
          }
        : undefined,
    error:
      task.errorCode && task.errorMessage
        ? { code: task.errorCode, message: task.errorMessage }
        : undefined,
  };
}

export function buildMockOutput(taskId: bigint) {
  return {
    assetIds: [`asset_result_${taskId.toString()}`],
    previewUrl: RESULT_PREVIEW,
  };
}
