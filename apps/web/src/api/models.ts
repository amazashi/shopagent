import { apiGet } from '@/shared/http';
import type { ModelCapability } from '@/types/domain';

export const modelsApi = {
  listByFeature(featureCode: string) {
    return apiGet<ModelCapability[]>(`/models`, { params: { featureCode } });
  },
};
