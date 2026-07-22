import type { GenerationTask, Work } from '@shopagent/database';

const RESULT_PREVIEW =
  'https://images.unsplash.com/photo-1612872087720-bb876e2e67d1?w=500&h=800&fit=crop';

export type WorkItem = {
  id: string;
  taskId: string;
  type: string;
  previewUrl: string;
  createdAt: string;
};

export function toWorkPublicId(id: bigint): string {
  return `work_${id.toString()}`;
}

export function parseWorkPublicId(publicId: string): bigint | null {
  if (!publicId.startsWith('work_')) return null;
  try {
    return BigInt(publicId.slice('work_'.length));
  } catch {
    return null;
  }
}

export function toTaskPublicId(id: bigint): string {
  return `task_${id.toString()}`;
}

export function resolvePreviewUrl(task: GenerationTask | null): string {
  if (task?.outputData) {
    const output = task.outputData as { previewUrl?: string; assetIds?: string[] };
    if (output.previewUrl) return output.previewUrl;
  }
  return RESULT_PREVIEW;
}

export function toWorkItem(work: Work, task: GenerationTask | null): WorkItem {
  return {
    id: toWorkPublicId(work.id),
    taskId: toTaskPublicId(work.taskId),
    type: work.workType,
    previewUrl: resolvePreviewUrl(task),
    createdAt: work.createdAt.toISOString(),
  };
}
