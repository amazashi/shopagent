import { http } from 'msw';
import type { ModelCapability } from '@/types/domain';
import { mockStore } from '../data/store';
import { getMockScenario } from '../scenarios';
import { API_PREFIX, mockFail, mockOk } from '../utils/response';

function filterModels(featureCode: string) {
  let models = [...mockStore.models];
  if (featureCode.includes('image')) {
    models = models.filter((m) => m.allowedModes.some((mode) => mode.includes('image')));
  } else if (featureCode.includes('video')) {
    models = models.filter((m) => m.allowedModes.some((mode) => mode.includes('video')));
  }
  return models;
}

export const modelsHandlers = [
  http.get(`${API_PREFIX}/models`, ({ request }) => {
    const scenario = getMockScenario();
    if (scenario === 'model_unavailable') {
      return mockOk([]);
    }

    const url = new URL(request.url);
    const featureCode = url.searchParams.get('featureCode') ?? '';

    if (scenario === 'server_error') {
      return mockFail('SERVER_ERROR', '模型服务不可用', 500);
    }

    return mockOk(filterModels(featureCode) satisfies ModelCapability[]);
  }),

  http.get(`${API_PREFIX}/models/:modelId/capability`, ({ params }) => {
    const scenario = getMockScenario();
    if (scenario === 'model_unavailable') {
      return mockFail('MODEL_UNAVAILABLE', '当前模型不可用', 503);
    }

    const model = mockStore.models.find((item) => item.modelId === String(params.modelId));
    if (!model) return mockFail('MODEL_UNAVAILABLE', '模型不存在', 404);
    if (!model.enabled) {
      return mockFail('MODEL_UNAVAILABLE', '该模型已禁用', 403);
    }

    return mockOk(model satisfies ModelCapability);
  }),
];
