import { http } from 'msw';
import type { CreateTaskRequest } from '@/api/task';
import type { GenerationTask, GenerationTaskType, Quote } from '@/types/domain';
import { addTransaction } from './credits';
import { mockStore, type MockTaskRecord, type MockWorkRecord } from '../data/store';
import { getMockScenario } from '../scenarios';
import { API_PREFIX, mockFail, mockOk } from '../utils/response';

const RESULT_PREVIEW =
  'https://images.unsplash.com/photo-1612872087720-bb876e2e67d1?w=500&h=800&fit=crop';

function createQuoteId() {
  return `quote_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function createTaskId() {
  return `task_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function createWorkId() {
  return `work_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function estimateCredits(payload: Record<string, unknown>): number {
  const modelCode = String(payload.modelCode ?? 'gpt-image-2');
  const model = mockStore.models.find((m) => m.modelId === modelCode);
  const base = model?.estimatedCredits ?? 20;
  const input = payload.input as Record<string, unknown> | undefined;
  const imageTypes = Array.isArray(input?.imageTypes) ? input.imageTypes : [];
  const multiplier = imageTypes.length > 0
    ? imageTypes.length
    : Number(input?.quantity ?? 1);
  return Math.round(base * multiplier);
}

function appendWork(task: MockTaskRecord) {
  const work: MockWorkRecord = {
    id: createWorkId(),
    taskId: task.id,
    type: task.featureCode,
    previewUrl: RESULT_PREVIEW,
    createdAt: new Date().toISOString(),
  };
  mockStore.works.unshift(work);
}

function advanceTask(task: MockTaskRecord): MockTaskRecord {
  const scenario = getMockScenario();
  if (['succeeded', 'failed', 'cancelled'].includes(task.status)) return task;

  task.pollCount += 1;

  if (scenario === 'task_timeout' && task.pollCount > 8) {
    task.status = 'failed';
    task.error = { code: 'TASK_FAILED', message: '任务超时' };
    mockStore.points.available += task.creditReserved;
    mockStore.points.frozen = Math.max(0, mockStore.points.frozen - task.creditReserved);
    addTransaction('release', task.creditReserved, task.id);
    return task;
  }

  if (task.pollCount === 1) {
    task.status = 'queued';
    task.progress = 5;
    task.queuePosition = 2;
    task.estimatedWaitSeconds = 12;
  } else if (task.pollCount <= 3) {
    task.status = 'running';
    task.progress = Math.min(90, task.pollCount * 30);
    task.queuePosition = undefined;
  } else if (scenario === 'task_failure') {
    task.status = 'failed';
    task.progress = 0;
    task.error = { code: 'TASK_FAILED', message: '模型生成失败（Mock 场景）' };
    mockStore.points.available += task.creditReserved;
    mockStore.points.frozen = Math.max(0, mockStore.points.frozen - task.creditReserved);
    addTransaction('release', task.creditReserved, task.id);
  } else {
    task.status = 'succeeded';
    task.progress = 100;
    task.creditConsumed = task.creditReserved;
    task.output = { assetIds: [`asset_result_${task.id}`] };
    mockStore.points.frozen = Math.max(0, mockStore.points.frozen - task.creditReserved);
    addTransaction('consume', -task.creditReserved, task.id);
    appendWork(task);
  }

  mockStore.tasks.set(task.id, task);
  return task;
}

export const taskHandlers = [
  http.post(`${API_PREFIX}/tasks/quote`, async ({ request }) => {
    const auth = request.headers.get('Authorization');
    if (!auth) return mockFail('AUTH_EXPIRED', '未登录', 401);

    const payload = (await request.json()) as Record<string, unknown>;
    const input = payload.input as Record<string, unknown> | undefined;
    const credits = estimateCredits(payload);
    const quote: Quote = {
      quoteId: createQuoteId(),
      credits,
      breakdown: {
        model: String(payload.modelCode ?? 'unknown'),
        duration: input?.duration as number | undefined,
        resolution: input?.resolution as string | undefined,
        featureMultiplier: Array.isArray(input?.imageTypes)
          ? input.imageTypes.length
          : Number(input?.quantity ?? 1),
      },
      expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
    };

    mockStore.quotes.set(quote.quoteId, {
      ...quote,
      featureCode: String(payload.featureCode ?? ''),
      modelCode: String(payload.modelCode ?? ''),
      used: false,
    });

    return mockOk(quote);
  }),

  http.post(`${API_PREFIX}/tasks`, async ({ request }) => {
    const scenario = getMockScenario();
    const auth = request.headers.get('Authorization');
    if (!auth) return mockFail('AUTH_EXPIRED', '未登录', 401);

    const idempotencyKey = request.headers.get('X-Idempotency-Key');
    if (idempotencyKey && mockStore.idempotencyKeys.has(idempotencyKey)) {
      const existingId = mockStore.idempotencyKeys.get(idempotencyKey)!;
      const existing = mockStore.tasks.get(existingId);
      if (existing) return mockOk(existing);
    }

    const body = (await request.json()) as CreateTaskRequest;
    const quote = mockStore.quotes.get(body.quoteId);
    if (!quote) {
      return mockFail('VALIDATION_ERROR', '报价不存在', 400);
    }
    if (quote.used) {
      return mockFail('VALIDATION_ERROR', '报价已失效，请重新获取', 400);
    }
    if (new Date(quote.expiresAt).getTime() < Date.now()) {
      return mockFail('VALIDATION_ERROR', '报价已过期，请重新获取', 400);
    }

    if (scenario === 'model_unavailable') {
      return mockFail('MODEL_UNAVAILABLE', '当前模型不可用', 503);
    }

    if (scenario === 'insufficient_credits' || mockStore.points.available < quote.credits) {
      return mockFail('INSUFFICIENT_CREDITS', '当前积分不足，请先充值', 409);
    }

    quote.used = true;
    mockStore.points.available -= quote.credits;
    mockStore.points.frozen += quote.credits;
    addTransaction('freeze', -quote.credits, body.quoteId);

    const task: MockTaskRecord = {
      id: createTaskId(),
      type: (body.featureCode as GenerationTaskType) || 'text_to_image',
      status: 'created',
      progress: 0,
      creditReserved: quote.credits,
      pollCount: 0,
      featureCode: body.featureCode,
      modelCode: body.modelCode,
    };

    mockStore.tasks.set(task.id, task);
    if (idempotencyKey) mockStore.idempotencyKeys.set(idempotencyKey, task.id);

    const queued = advanceTask({ ...task, status: 'queued', pollCount: 0 });
    return mockOk(queued, { status: 201 });
  }),

  http.get(`${API_PREFIX}/tasks/:taskId/steps`, ({ params }) => {
    const task = mockStore.tasks.get(String(params.taskId));
    if (!task) return mockFail('TASK_NOT_FOUND', '任务不存在', 404);
    const codes = task.type.startsWith('viral_')
      ? ['validate_input', 'script_plan', 'storyboard_loop', 'concat_publish']
      : ['validate_input', 'generate', 'publish'];
    const completed = Math.floor((task.progress / 100) * codes.length);
    const items = codes.map((stepCode, index) => {
      const stepNo = index + 1;
      const failed = task.status === 'failed' && index === completed;
      const running = task.status === 'running' && index === completed;
      return {
        id: `step_${task.id}_${stepNo}`,
        stepNo,
        stepCode,
        status: failed ? 'failed' : running ? 'running' : index < completed ? 'succeeded' : 'pending',
        reused: false,
        retryCount: 0,
        maxRetries: 3,
        summary: index < completed ? stepCode : undefined,
        errorMessage: failed ? task.error?.message : undefined,
      };
    });
    return mockOk({ items, total: items.length });
  }),

  http.get(`${API_PREFIX}/tasks/:taskId`, ({ params }) => {
    const task = mockStore.tasks.get(String(params.taskId));
    if (!task) return mockFail('TASK_NOT_FOUND', '任务不存在', 404);

    const updated = advanceTask({ ...task });
    return mockOk(updated satisfies GenerationTask);
  }),

  http.get(`${API_PREFIX}/tasks`, () => {
    const items = Array.from(mockStore.tasks.values()).sort((a, b) =>
      b.id.localeCompare(a.id),
    );
    return mockOk({ items, total: items.length });
  }),

  http.post(`${API_PREFIX}/tasks/:taskId/cancel`, ({ params }) => {
    const task = mockStore.tasks.get(String(params.taskId));
    if (!task) return mockFail('TASK_NOT_FOUND', '任务不存在', 404);
    if (['succeeded', 'failed', 'cancelled'].includes(task.status)) {
      return mockOk(task);
    }

    task.status = 'cancelled';
    mockStore.points.available += task.creditReserved;
    mockStore.points.frozen = Math.max(0, mockStore.points.frozen - task.creditReserved);
    addTransaction('release', task.creditReserved, task.id);
    mockStore.tasks.set(task.id, task);
    return mockOk(task);
  }),

  http.post(`${API_PREFIX}/tasks/:taskId/retry`, ({ params }) => {
    const old = mockStore.tasks.get(String(params.taskId));
    if (!old) return mockFail('TASK_NOT_FOUND', '任务不存在', 404);

    const retryTask: MockTaskRecord = {
      ...old,
      id: createTaskId(),
      status: 'queued',
      progress: 0,
      pollCount: 0,
      error: undefined,
      output: undefined,
      creditConsumed: undefined,
    };
    mockStore.tasks.set(retryTask.id, retryTask);
    return mockOk(advanceTask(retryTask));
  }),
];
