import { randomUUID } from 'node:crypto';
import type {
  AiProviderAdapter,
  ProviderPollResult,
  ProviderSubmitInput,
  ProviderSubmitResult,
} from './types';

const RESULT_PREVIEW =
  'https://images.unsplash.com/photo-1612872087720-bb876e2e67d1?w=500&h=800&fit=crop';

type MockJob = {
  taskId: bigint;
  startedAt: number;
  failNext: boolean;
};

export class MockImageProvider implements AiProviderAdapter {
  readonly name = 'mock';
  private readonly jobs = new Map<string, MockJob>();

  async submit(input: ProviderSubmitInput): Promise<ProviderSubmitResult> {
    const providerTaskId = `mock_${input.taskId}_${randomUUID().slice(0, 8)}`;
    this.jobs.set(providerTaskId, {
      taskId: input.taskId,
      startedAt: Date.now(),
      failNext: input.input.__mockFail === true,
    });
    return { providerTaskId };
  }

  async poll(providerTaskId: string): Promise<ProviderPollResult> {
    const job = this.jobs.get(providerTaskId);
    if (!job) {
      return { status: 'failed', errorCode: 'PROVIDER_NOT_FOUND', errorMessage: 'Mock job missing' };
    }

    const elapsed = Date.now() - job.startedAt;
    if (job.failNext) {
      this.jobs.delete(providerTaskId);
      return {
        status: 'failed',
        errorCode: 'PROVIDER_MOCK_FAILURE',
        errorMessage: 'Mock provider simulated failure',
      };
    }

    if (elapsed < 400) {
      return { status: 'running', progress: Math.min(80, Math.floor((elapsed / 400) * 80)) };
    }

    this.jobs.delete(providerTaskId);
    return {
      status: 'succeeded',
      progress: 100,
      outputs: [
        {
          url: RESULT_PREVIEW,
          assetId: `asset_result_${job.taskId.toString()}`,
        },
      ],
    };
  }
}
