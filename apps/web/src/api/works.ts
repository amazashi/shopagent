import { apiGet } from '@/shared/http';

export interface WorkItem {
  id: string;
  taskId: string;
  type: string;
  previewUrl: string;
  createdAt: string;
}

export const worksApi = {
  list(params?: { page?: number; pageSize?: number }) {
    return apiGet<{ items: WorkItem[]; total: number }>('/works', { params });
  },

  getById(workId: string) {
    return apiGet<WorkItem>(`/works/${workId}`);
  },
};
