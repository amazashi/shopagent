import type { AiModel, GenerationTask, Prisma, PrismaClient } from '@shopagent/database';
import { nextSnowflakeId } from '../id.util';
import { completeTaskWithConsumedPoints, releaseFrozenPoints } from '../credits/ledger';
import { buildTaskOutput, sleep } from './output';
import { ProviderRegistry } from './registry';
import { ingestProviderOutput } from '../storage/result-ingest';
import type { ProviderCallAttempt, ProviderCallLogInput } from './types';
import {
  resolveImageSource,
  resolveMediaBytes,
  resolveProviderMediaUrl,
} from '../viral-copy/media-access';
import {
  providerConcurrency,
  providerConcurrencySummary,
  ProviderConcurrencyTimeoutError,
  type ProviderConcurrencyLease,
} from './concurrency';

export class ProviderRunner {
  private readonly registry = new ProviderRegistry();

  constructor(private readonly prisma: PrismaClient) {}

  async execute(task: GenerationTask, model: AiModel) {
    const featureSnapshot = task.featureSnapshot as {
      featureCode?: string;
      modelCode?: string;
    } | null;
    const featureCode = featureSnapshot?.featureCode ?? 'text_to_image';
    const modelCode = featureSnapshot?.modelCode ?? model.modelCode;
    const adapter = this.registry.resolveForModel({
      provider: model.provider,
      modelCode,
      providerModelCode: model.providerModelCode,
    });

    const started = Date.now();
    let providerTaskId: string | undefined;
    const taskStepId = await this.startProviderStep(task, model, featureCode, modelCode);
    let concurrencyLease: ProviderConcurrencyLease | undefined;

    try {
      concurrencyLease = await providerConcurrency.acquire({
        provider: adapter.name,
        modelCode,
        modelType: model.modelType,
      });
      if (concurrencyLease.waitMs > 0) {
        console.log(
          `[worker] Provider slot acquired key=${concurrencyLease.key} waitMs=${concurrencyLease.waitMs} limit=${concurrencyLease.limit}`,
        );
      }
      if (await this.isCancelled(task.id)) {
        await this.finishProviderStep(taskStepId, 'cancelled', {
          summary: 'Task cancelled before Provider submit',
        });
        await releaseFrozenPoints(this.prisma, task.id);
        return;
      }

      const input = await this.hydrateProviderInput(
        task.userId,
        featureCode,
        (task.inputData ?? {}) as Record<string, unknown>,
      );
      const submitStarted = Date.now();
      let submit;
      try {
        submit = await adapter.submit({
          taskId: task.id,
          taskStepId,
          featureCode,
          modelCode,
          provider: model.provider,
          providerModelCode: model.providerModelCode,
          input,
        });
      } catch (error) {
        await this.logProviderAttempts({
          attempts: this.errorCallAttempts(error),
          taskStepId,
          taskId: task.id,
          provider: adapter.name,
        });
        await this.logCall({
          taskStepId,
          taskId: task.id,
          provider: adapter.name,
          operation: 'submit',
          status: 'error',
          latencyMs: Date.now() - submitStarted,
          errorCode: this.providerErrorCode(error),
          errorMessage: error instanceof Error ? error.message : String(error),
          requestSummary: {
            featureCode,
            modelCode,
            ...providerConcurrencySummary(concurrencyLease),
          },
        });
        throw error;
      }
      providerTaskId = submit.providerTaskId;
      await this.logProviderAttempts({
        attempts: submit.callAttempts ?? [],
        taskStepId,
        taskId: task.id,
        provider: adapter.name,
        providerTaskId,
      });
      await this.logCall({
        taskStepId,
        taskId: task.id,
        provider: adapter.name,
        operation: 'submit',
        providerTaskId,
        status: 'succeeded',
        latencyMs: Date.now() - submitStarted,
        requestSummary: {
          featureCode,
          modelCode,
          ...providerConcurrencySummary(concurrencyLease),
        },
        responseSummary: { accepted: true },
      });

      await this.updateProviderStep(taskStepId, {
        providerTaskId,
        status: 'running',
      });

      await this.prisma.generationTask.update({
        where: { id: task.id },
        data: {
          status: 'running',
          progress: 10,
          startedAt: task.startedAt ?? new Date(),
          updatedAt: new Date(),
        },
      });

      const isVideo =
        featureCode.includes('video') ||
        model.modelType === 'video' ||
        adapter.name.includes('video');
      // Video jobs can take several minutes — poll longer and slower.
      const maxAttempts = isVideo
        ? Number(process.env.VIDEO_POLL_MAX_ATTEMPTS ?? 180)
        : Number(process.env.IMAGE_POLL_MAX_ATTEMPTS ?? 120);
      const pollIntervalMs = isVideo
        ? Number(process.env.VIDEO_API_POLL_INTERVAL_MS ?? 8_000)
        : Number(process.env.IMAGE_POLL_INTERVAL_MS ?? 1_000);

      for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
        if (await this.isCancelled(task.id)) {
          await this.finishProviderStep(taskStepId, 'cancelled', {
            summary: 'Task cancelled while polling Provider',
          });
          await releaseFrozenPoints(this.prisma, task.id);
          return;
        }

        const pollStarted = Date.now();
        let result;
        try {
          result = await adapter.poll(providerTaskId);
        } catch (error) {
          await this.logCall({
            taskStepId,
            taskId: task.id,
            provider: adapter.name,
            operation: 'poll',
            providerTaskId,
            attemptNo: attempt + 1,
            status: 'error',
            latencyMs: Date.now() - pollStarted,
            errorMessage: error instanceof Error ? error.message : String(error),
          });
          throw error;
        }
        await this.logProviderAttempts({
          attempts: result.callAttempts ?? [],
          taskStepId,
          taskId: task.id,
          provider: adapter.name,
          providerTaskId,
        });
        await this.logCall({
          taskStepId,
          taskId: task.id,
          provider: adapter.name,
          operation: 'poll',
          providerTaskId,
          attemptNo: attempt + 1,
          status: result.status,
          latencyMs: Date.now() - pollStarted,
          errorCode: result.errorCode,
          errorMessage: result.errorMessage,
          responseSummary: {
            progress: result.progress,
            outputCount: result.outputs?.length ?? 0,
          },
        });

        if (result.status === 'running' || result.status === 'pending') {
          await this.prisma.generationTask.update({
            where: { id: task.id },
            data: {
              progress: result.progress ?? 50,
              updatedAt: new Date(),
            },
          });
          await sleep(pollIntervalMs);
          continue;
        }

        if (result.status === 'failed') {
          await this.finishProviderStep(taskStepId, 'failed', {
            errorCode: result.errorCode ?? 'PROVIDER_FAILED',
            summary: result.errorMessage ?? 'Provider failed',
          });
          await this.failTask(
            task.id,
            result.errorCode ?? 'PROVIDER_FAILED',
            result.errorMessage ?? 'Provider failed',
          );
          await this.markTrainingAssetFailed(task, featureCode);
          await releaseFrozenPoints(this.prisma, task.id);
          return;
        }

        const output = result.outputs?.[0];
        await concurrencyLease.release();
        concurrencyLease = undefined;
        if (featureCode === 'avatar_create' || featureCode === 'voice_clone') {
          await this.completeTrainingResource(task, featureCode, output, taskStepId, started);
          return;
        }
        let previewUrl = output?.url ?? '';
        let assetPublicId = output?.assetId;

        const ingested = await ingestProviderOutput(this.prisma, {
          userId: task.userId,
          taskId: task.id,
          featureCode,
          sourceUrl: previewUrl,
        });
        if (ingested) {
          previewUrl = ingested.previewUrl;
          assetPublicId = ingested.assetId;
          console.log(`[worker] ingested result to OSS -> ${assetPublicId}`);
        }

        const outputData = buildTaskOutput(task.id, previewUrl, assetPublicId);

        await this.finishProviderStep(taskStepId, 'succeeded', {
          summary: `Provider completed in ${Date.now() - started}ms`,
          outputData: {
            assetIds: outputData.assetIds,
            hasPreviewUrl: Boolean(outputData.previewUrl),
          },
        });
        await completeTaskWithConsumedPoints(this.prisma, task.id, {
          status: 'succeeded',
          progress: 100,
          outputData,
          finishedAt: new Date(),
          updatedAt: new Date(),
        });
        await this.createWork(task, outputData);
        void started;
        return;
      }

      await this.finishProviderStep(taskStepId, 'failed', {
        errorCode: 'PROVIDER_TIMEOUT',
        summary: 'Provider polling timed out',
      });
      await this.failTask(task.id, 'PROVIDER_TIMEOUT', 'Provider polling timed out');
      await this.markTrainingAssetFailed(task, featureCode);
      await releaseFrozenPoints(this.prisma, task.id);
    } catch (error) {
      const errorCode = this.providerErrorCode(error);
      await this.finishProviderStep(taskStepId, 'failed', {
        errorCode,
        summary: error instanceof Error ? error.message : String(error),
      });
      await this.failTask(
        task.id,
        errorCode,
        error instanceof Error ? error.message : String(error),
      );
      await this.markTrainingAssetFailed(task, featureCode);
      await releaseFrozenPoints(this.prisma, task.id);
    } finally {
      await concurrencyLease?.release();
    }
  }

  private async startProviderStep(
    task: GenerationTask,
    model: AiModel,
    featureCode: string,
    modelCode: string,
  ): Promise<bigint | undefined> {
    const now = new Date();
    try {
      const existing = await this.prisma.taskStep.findFirst({
        where: { taskId: task.id, stepNo: 1 },
        select: { id: true },
      });
      const data = {
        stepCode: 'provider_generate',
        capability: model.modelType,
        modelId: model.id,
        modelSnapshot: {
          featureCode,
          modelCode,
          provider: model.provider,
          providerModelCode: model.providerModelCode,
        } as Prisma.InputJsonValue,
        status: 'running',
        inputData: { featureCode, modelCode } as Prisma.InputJsonValue,
        startedAt: now,
        finishedAt: null,
        errorCode: null,
        errorMessage: null,
        updatedAt: now,
      };
      if (existing) {
        await this.prisma.taskStep.update({ where: { id: existing.id }, data });
        return existing.id;
      }
      const id = nextSnowflakeId();
      await this.prisma.taskStep.create({
        data: {
          id,
          taskId: task.id,
          stepNo: 1,
          ...data,
          estimatedPoints: task.estimatedPoints,
          consumedPoints: 0n,
          retryCount: 0,
          maxRetries: 3,
          createdAt: now,
        },
      });
      return id;
    } catch (error) {
      console.warn(
        `[worker] failed to create Provider metric step for task=${task.id}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return undefined;
    }
  }

  private async updateProviderStep(
    stepId: bigint | undefined,
    data: Prisma.TaskStepUpdateInput,
  ) {
    if (!stepId) return;
    try {
      await this.prisma.taskStep.update({ where: { id: stepId }, data });
    } catch (error) {
      console.warn(
        `[worker] failed to update Provider metric step=${stepId}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  private async finishProviderStep(
    stepId: bigint | undefined,
    status: 'succeeded' | 'failed' | 'cancelled',
    result: {
      summary: string;
      errorCode?: string;
      outputData?: Record<string, unknown>;
    },
  ) {
    await this.updateProviderStep(stepId, {
      status,
      outputData: {
        summary: result.summary,
        ...(result.outputData ?? {}),
      } as Prisma.InputJsonValue,
      errorCode: result.errorCode ?? null,
      errorMessage: status === 'failed' ? result.summary : null,
      finishedAt: new Date(),
      updatedAt: new Date(),
    });
  }

  private async createWork(
    task: GenerationTask,
    outputData: ReturnType<typeof buildTaskOutput>,
  ) {
    void outputData;
    const existing = await this.prisma.work.findFirst({
      where: { taskId: task.id, deletedAt: null },
    });
    if (existing) return;

    const featureSnapshot = task.featureSnapshot as { featureCode?: string } | null;
    const workType = featureSnapshot?.featureCode ?? 'text_to_image';
    const now = new Date();

    await this.prisma.work.create({
      data: {
        id: nextSnowflakeId(),
        userId: task.userId,
        taskId: task.id,
        workType,
        title: `${workType} result`,
        visibility: 'private',
        status: 'ready',
        createdAt: now,
        updatedAt: now,
      },
    });
  }

  private async hydrateProviderInput(
    userId: bigint,
    featureCode: string,
    input: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    if (featureCode === 'avatar_create' || featureCode === 'voice_clone') {
      const assetPublicId = this.trainingAssetPublicId(featureCode, input);
      const source = await resolveProviderMediaUrl(this.prisma, userId, assetPublicId);
      return {
        ...input,
        __trainingAssetId: assetPublicId,
        __sourceUrl: source.url,
        __sourceMimeType: source.mimeType,
      };
    }

    if (featureCode === 'digital_human') {
      const avatarId = await this.resolveHiflyResourceId(
        userId,
        input.avatarId ?? input.avatar,
        'avatar',
      );
      const voiceId =
        typeof input.script === 'string' && input.script.trim()
          ? await this.resolveHiflyResourceId(
              userId,
              input.voiceId ?? input.voice,
              'voice',
            )
          : undefined;
      const resolvedInput = {
        ...input,
        avatarId,
        avatar: avatarId,
        ...(voiceId ? { voiceId, voice: voiceId } : {}),
      };

      if (typeof input.audioAssetId !== 'string') return resolvedInput;
      const audioAssetId = input.audioAssetId.trim();
      if (!audioAssetId) throw new Error('digital_human audio mode requires audioAssetId');
      const source = await resolveProviderMediaUrl(this.prisma, userId, audioAssetId);
      if (!source.mimeType.startsWith('audio/')) {
        throw new Error(
          `digital_human audio mode requires an audio asset, received ${source.mimeType}`,
        );
      }
      return {
        ...resolvedInput,
        mode: 'audio',
        __audioUrl: source.url,
        __audioMimeType: source.mimeType,
      };
    }

    if (['translate', 'video_edit'].includes(featureCode)) {
      const videoAssetId = typeof input.videoAssetId === 'string' ? input.videoAssetId.trim() : '';
      if (!videoAssetId) throw new Error(`${featureCode} requires videoAssetId`);
      const source = await resolveMediaBytes(this.prisma, userId, videoAssetId);
      if (!source.mimeType.startsWith('video/')) {
        throw new Error(`${featureCode} requires a video asset, received ${source.mimeType}`);
      }
      if (featureCode === 'translate') return { ...input, __videoSource: source };

      const providerSource = await resolveProviderMediaUrl(
        this.prisma,
        userId,
        videoAssetId,
      );
      const referenceImageIds = Array.isArray(input.referenceImageAssetIds)
        ? input.referenceImageAssetIds.map(String).slice(0, 9)
        : [];
      const referenceImageUrls: string[] = [];
      for (const assetId of referenceImageIds) {
        const resolved = await resolveImageSource(this.prisma, userId, assetId);
        if (/^https?:\/\//i.test(resolved.value)) referenceImageUrls.push(resolved.value);
      }
      return {
        ...input,
        __videoSource: source,
        __videoUrl: providerSource.url,
        referenceImageUrls,
      };
    }

    if (featureCode === 'image_to_video') {
      const ids = (Array.isArray(input.frameAssetIds)
        ? input.frameAssetIds.map(String)
        : [])
        .map((item) => item.trim())
        .filter(Boolean)
        .filter((item, index, all) => all.indexOf(item) === index)
        .slice(0, 2);
      if (ids.length === 0) {
        throw new Error('image_to_video requires at least one image asset');
      }

      const imageUrls = [];
      for (const assetId of ids) {
        const resolved = await resolveImageSource(this.prisma, userId, assetId);
        if (!/^https?:\/\//i.test(resolved.value)) {
          throw new Error(`Public image URL unavailable for ${assetId}`);
        }
        imageUrls.push(resolved.value);
      }
      return {
        ...input,
        imageUrls,
      };
    }

    if (featureCode === 'reference_video') {
      const collectIds = (arrayValue: unknown, singleValue?: unknown) => {
        const values = Array.isArray(arrayValue)
          ? arrayValue.map(String)
          : typeof singleValue === 'string'
            ? [singleValue]
            : [];
        return values
          .map((item) => item.trim())
          .filter(Boolean)
          .filter((item, index, all) => all.indexOf(item) === index);
      };
      const imageIds = collectIds(input.referenceImageAssetIds);
      const videoIds = collectIds(
        input.referenceVideoAssetIds,
        input.referenceVideoAssetId,
      );
      const audioIds = collectIds(
        input.referenceAudioAssetIds,
        input.referenceAudioAssetId,
      );
      if (imageIds.length + videoIds.length + audioIds.length === 0) {
        throw new Error('reference_video requires at least one reference asset');
      }

      const resolveUrls = async (
        ids: string[],
        mimePrefix: 'image/' | 'video/' | 'audio/',
      ) => {
        const urls: string[] = [];
        for (const assetId of ids) {
          const resolved = await resolveProviderMediaUrl(this.prisma, userId, assetId);
          if (!resolved.mimeType.startsWith(mimePrefix)) {
            throw new Error(
              `${assetId} must be ${mimePrefix.slice(0, -1)}, received ${resolved.mimeType}`,
            );
          }
          urls.push(resolved.url);
        }
        return urls;
      };
      const [referenceImageUrls, referenceVideoUrls, referenceAudioUrls] =
        await Promise.all([
          resolveUrls(imageIds, 'image/'),
          resolveUrls(videoIds, 'video/'),
          resolveUrls(audioIds, 'audio/'),
        ]);
      return {
        ...input,
        imageUrls: referenceImageUrls,
        referenceImageUrls,
        referenceVideoUrls,
        referenceAudioUrls,
      };
    }

    if (!['image_edit', 'reference_image'].includes(featureCode)) return input;

    const ids = [
      ...(typeof input.imageAssetId === 'string' ? [input.imageAssetId] : []),
      ...(Array.isArray(input.imageAssetIds) ? input.imageAssetIds.map(String) : []),
    ]
      .map((item) => item.trim())
      .filter(Boolean)
      .filter((item, index, all) => all.indexOf(item) === index)
      .slice(0, featureCode === 'image_edit' ? 1 : 15);
    if (ids.length === 0) {
      throw new Error(`${featureCode} requires at least one image asset`);
    }

    const references = [];
    for (const assetId of ids) {
      const resolved = await resolveImageSource(this.prisma, userId, assetId);
      if (!resolved.bytes?.length) {
        throw new Error(`Image bytes unavailable for ${assetId}`);
      }
      references.push({
        bytes: resolved.bytes,
        mimeType: resolved.mimeType,
        url: resolved.value,
      });
    }
    return { ...input, __imageReferences: references };
  }

  private trainingAssetPublicId(
    featureCode: string,
    input: Record<string, unknown>,
  ): string {
    const candidates =
      featureCode === 'voice_clone'
        ? [input.audioAssetId, input.assetId]
        : [
            input.videoAssetId,
            input.imageAssetId,
            input.assetId,
            ...(Array.isArray(input.videoAssetIds) ? input.videoAssetIds : []),
            ...(Array.isArray(input.imageAssetIds) ? input.imageAssetIds : []),
          ];
    const value = candidates.find(
      (candidate) => typeof candidate === 'string' && candidate.startsWith('asset_'),
    );
    if (typeof value !== 'string') throw new Error(`${featureCode} requires a training asset`);
    return value;
  }

  private async resolveHiflyResourceId(
    userId: bigint,
    value: unknown,
    kind: 'avatar' | 'voice',
  ): Promise<string> {
    if (typeof value !== 'string' || !value.trim()) {
      throw new Error(`${kind} is required for HiFly digital human`);
    }
    const publicId = value.trim();
    if (!publicId.startsWith('asset_')) return publicId;
    const numericId = BigInt(publicId.slice('asset_'.length));
    const asset = await this.prisma.mediaAsset.findFirst({
      where: {
        id: numericId,
        userId,
        provider: 'hifly',
        providerResourceId: { not: null },
        status: 'ready',
        deletedAt: null,
      },
      select: { providerResourceId: true, objectKey: true },
    });
    const expectedPurpose = kind === 'avatar' ? 'avatar' : 'audio';
    if (!asset?.providerResourceId || asset.objectKey.split('/')[0] !== expectedPurpose) {
      throw new Error(`${publicId} is not a completed HiFly ${kind}`);
    }
    return `hifly-${kind}:${asset.providerResourceId}`;
  }

  private async completeTrainingResource(
    task: GenerationTask,
    featureCode: string,
    output: import('./types').ProviderOutput | undefined,
    taskStepId: bigint | undefined,
    started: number,
  ) {
    const expectedType = featureCode === 'avatar_create' ? 'avatar' : 'voice';
    if (output?.resourceType !== expectedType || !output.resourceId) {
      throw new Error(`HiFly ${expectedType} training completed without resource id`);
    }
    const input = (task.inputData ?? {}) as Record<string, unknown>;
    const assetPublicId = this.trainingAssetPublicId(featureCode, input);
    const assetId = BigInt(assetPublicId.slice('asset_'.length));
    await this.prisma.mediaAsset.update({
      where: { id: assetId },
      data: {
        provider: 'hifly',
        providerResourceId: output.resourceId,
        status: 'ready',
        ...(output.url ? { url: output.url } : {}),
      },
    });
    const outputData = {
      assetIds: [assetPublicId],
      previewUrl: output.url || undefined,
      resourceType: expectedType,
      providerResourceId: output.resourceId,
    };
    await this.finishProviderStep(taskStepId, 'succeeded', {
      summary: `HiFly ${expectedType} training completed in ${Date.now() - started}ms`,
      outputData: {
        assetIds: outputData.assetIds,
        resourceType: expectedType,
        providerResourceId: output.resourceId,
      },
    });
    await completeTaskWithConsumedPoints(this.prisma, task.id, {
      status: 'succeeded',
      progress: 100,
      outputData,
      finishedAt: new Date(),
      updatedAt: new Date(),
    });
  }

  private async markTrainingAssetFailed(task: GenerationTask, featureCode: string) {
    if (!['avatar_create', 'voice_clone'].includes(featureCode)) return;
    try {
      const assetPublicId = this.trainingAssetPublicId(
        featureCode,
        (task.inputData ?? {}) as Record<string, unknown>,
      );
      await this.prisma.mediaAsset.update({
        where: { id: BigInt(assetPublicId.slice('asset_'.length)) },
        data: { status: 'failed' },
      });
    } catch (error) {
      console.warn(
        `[worker] failed to mark training asset failed task=${task.id}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  private async isCancelled(taskId: bigint): Promise<boolean> {
    const fresh = await this.prisma.generationTask.findUnique({
      where: { id: taskId },
      select: { status: true },
    });
    return fresh?.status === 'cancelled';
  }

  private async failTask(taskId: bigint, errorCode: string, errorMessage: string) {
    await this.prisma.generationTask.update({
      where: { id: taskId },
      data: {
        status: 'failed',
        progress: 0,
        errorCode,
        errorMessage,
        finishedAt: new Date(),
        updatedAt: new Date(),
      },
    });
  }

  private providerErrorCode(error: unknown): string {
    if (error instanceof ProviderConcurrencyTimeoutError) return error.code;
    const code = (error as { code?: unknown } | null)?.code;
    return typeof code === 'string' && code.startsWith('PROVIDER_')
      ? code
      : 'PROVIDER_ERROR';
  }

  private errorCallAttempts(error: unknown): ProviderCallAttempt[] {
    const attempts = (error as { callAttempts?: unknown } | null)?.callAttempts;
    return Array.isArray(attempts) ? (attempts as ProviderCallAttempt[]) : [];
  }

  private async logProviderAttempts(input: {
    attempts: ProviderCallAttempt[];
    taskStepId?: bigint;
    taskId: bigint;
    provider: string;
    providerTaskId?: string;
  }) {
    for (const attempt of input.attempts) {
      await this.logCall({
        taskStepId: input.taskStepId,
        taskId: input.taskId,
        provider: input.provider,
        operation: 'http',
        providerTaskId: input.providerTaskId,
        attemptNo: attempt.attemptNo,
        status: attempt.status,
        latencyMs: attempt.latencyMs,
        httpStatus: attempt.httpStatus,
        errorCode: attempt.errorCode,
        errorMessage: attempt.errorMessage,
        requestSummary: attempt.requestSummary,
        responseSummary: {
          retryable: attempt.retryable,
          retryDelayMs: attempt.retryDelayMs,
        },
      });
    }
  }

  private async logCall(input: ProviderCallLogInput) {
    if (!input.taskStepId) return;
    try {
      await this.prisma.providerCallLog.create({
        data: {
          id: nextSnowflakeId(),
          taskStepId: input.taskStepId,
          provider: input.provider,
          operation: input.operation,
          providerTaskId: input.providerTaskId,
          attemptNo: input.attemptNo ?? 1,
          status: input.status,
          requestSummary: input.requestSummary as Prisma.InputJsonValue | undefined,
          responseSummary: input.responseSummary as Prisma.InputJsonValue | undefined,
          latencyMs: input.latencyMs,
          httpStatus: input.httpStatus,
          errorCode: input.errorCode,
          errorMessage: input.errorMessage,
          createdAt: new Date(),
        },
      });
    } catch (error) {
      console.warn(
        `[worker] failed to persist Provider call metric task=${input.taskId}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}
