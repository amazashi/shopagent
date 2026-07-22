import type { GenerationTask, GenerationTaskStatus } from '@/types/domain';

const ACTIVE_STATUSES = new Set<GenerationTaskStatus>(['created', 'queued', 'running']);

export const RESULT_THUMB =
  'https://images.unsplash.com/photo-1612872087720-bb876e2e67d1?w=400&h=240&fit=crop';

export const GENERATING_GRADIENT =
  'linear-gradient(135deg, #f97316 0%, #ec4899 45%, #8b5cf6 100%)';

export interface QueueDisplayItem {
  id: string;
  status: 'generating' | 'done' | 'failed';
  type: 'image' | 'video';
  thumb?: string;
  gradient?: string;
  progress?: number;
  featureCode?: string;
  credits?: number;
}

export function mapTaskToQueueItem(
  task: GenerationTask & { featureCode?: string },
): QueueDisplayItem {
  const expectsVideo =
    task.type === 'text_to_video' ||
    task.type === 'viral_create' ||
    task.type === 'viral_copy' ||
    task.type === 'translate' ||
    task.featureCode?.includes('video');
  const previewUrl = task.output?.previewUrl;
  const outputIsVideo = Boolean(
    previewUrl && (/\.(mp4|webm|mov)(?:$|[?#])/i.test(previewUrl) || /\/video\//i.test(previewUrl)),
  );
  const type: 'image' | 'video' =
    task.status === 'succeeded' ? (outputIsVideo ? 'video' : 'image') : expectsVideo ? 'video' : 'image';

  if (task.status === 'failed' || task.status === 'cancelled') {
    return {
      id: task.id,
      status: 'failed',
      type,
      gradient: GENERATING_GRADIENT,
      progress: task.progress,
      featureCode: task.featureCode,
      credits: task.creditReserved,
    };
  }

  if (ACTIVE_STATUSES.has(task.status)) {
    return {
      id: task.id,
      status: 'generating',
      type,
      gradient: GENERATING_GRADIENT,
      progress: task.progress,
      featureCode: task.featureCode,
      credits: task.creditReserved,
    };
  }

  return {
    id: task.id,
    status: 'done',
    type,
    thumb: previewUrl || RESULT_THUMB,
    featureCode: task.featureCode,
    credits: task.creditConsumed ?? task.creditReserved,
  };
}
