import { apiGet, apiPost } from '@/shared/http';
import type { GenerationTask, Quote, TaskStepItem } from '@/types/domain';

export interface CreateTaskRequest {
  featureCode: string;
  modelCode: string;
  quoteId: string;
  input: Record<string, unknown>;
}

export const taskApi = {
  quote(payload: Record<string, unknown>) {
    return apiPost<Quote>('/tasks/quote', payload);
  },

  create(payload: CreateTaskRequest) {
    return apiPost<GenerationTask>('/tasks', payload);
  },

  getById(taskId: string, signal?: AbortSignal) {
    return apiGet<GenerationTask>(`/tasks/${taskId}`, { signal });
  },

  listSteps(taskId: string, signal?: AbortSignal) {
    return apiGet<{ items: TaskStepItem[]; total: number }>(`/tasks/${taskId}/steps`, { signal });
  },

  cancel(taskId: string) {
    return apiPost<GenerationTask>(`/tasks/${taskId}/cancel`);
  },

  retry(taskId: string) {
    return apiPost<GenerationTask>(`/tasks/${taskId}/retry`);
  },

  list(params?: { page?: number; pageSize?: number }) {
    return apiGet<{ items: GenerationTask[]; total: number }>('/tasks', { params });
  },
};
