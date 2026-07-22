import type { GenerationTask, Prisma, PrismaClient } from '@shopagent/database';
import { nextSnowflakeId } from '../id.util';
import { completeTaskWithConsumedPoints, releaseFrozenPoints } from '../credits/ledger';
import { ingestOrKeepUrl } from '../storage/result-ingest';
import { resolveImageSource } from '../viral-copy/media-access';
import { generateViralCopyImage } from '../viral-copy/providers/image-gen';
import { prepareWorkflowResume, throwIfWorkflowTestFailure } from '../workflow/resume';
import { runWithWorkflowProviderContext } from '../provider/workflow-execution';
import { planListingPromptGroups } from './listing-qwen';
import {
  IMAGE_SET_STEPS,
  aspectRatioToImageSize,
  createInitialImageSetContext,
  type ImageSetContext,
  type ImageSetStepCode,
} from './types';

function asJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * Listing / 商品套图 multi-step:
 * validate → Qwen A group prompts → loop reference image gen → publish
 */
export class ImageSetOrchestrator {
  constructor(private readonly prisma: PrismaClient) {}

  async execute(task: GenerationTask, modelCode: string) {
    const input = (task.inputData ?? {}) as Record<string, unknown>;
    const resume = await prepareWorkflowResume({
      prisma: this.prisma,
      task,
      steps: IMAGE_SET_STEPS,
      initialContext: createInitialImageSetContext(input),
      modelCode,
    });
    let ctx = resume.context;

    if (!ctx.userPrompt.trim()) {
      await this.fail(task.id, 'VALIDATION_ERROR', '请填写产品卖点/产品信息');
      await releaseFrozenPoints(this.prisma, task.id);
      return;
    }
    if (ctx.productAssetIds.length === 0) {
      await this.fail(task.id, 'VALIDATION_ERROR', '请至少上传一张产品图');
      await releaseFrozenPoints(this.prisma, task.id);
      return;
    }
    if (ctx.imageTypes.length === 0) {
      await this.fail(task.id, 'VALIDATION_ERROR', '请至少选择一种图片类型');
      await releaseFrozenPoints(this.prisma, task.id);
      return;
    }

    await this.prisma.generationTask.update({
      where: { id: task.id },
      data: {
        status: 'running',
        progress: Math.min(95, Math.round((resume.startIndex / IMAGE_SET_STEPS.length) * 90) + 5),
        startedAt: task.startedAt ?? new Date(),
        updatedAt: new Date(),
        outputData: asJson({
          context: ctx,
          stage: ctx.stage ?? 'validate_input',
          stageLabel:
            resume.startIndex > 0
              ? `从失败步骤续跑（已复用 ${resume.startIndex}/${IMAGE_SET_STEPS.length}）`
              : '准备执行',
          stepsDone: resume.startIndex,
          stepsTotal: IMAGE_SET_STEPS.length,
          resumedFromTaskId: resume.resumedFromTaskId,
          reusedStepCodes: resume.reusedStepCodes,
        }),
      },
    });

    try {
      for (let i = resume.startIndex; i < IMAGE_SET_STEPS.length; i += 1) {
        if (await this.isCancelled(task.id)) {
          await releaseFrozenPoints(this.prisma, task.id);
          return;
        }
        const def = IMAGE_SET_STEPS[i];
        const progress = Math.min(95, Math.round(((i + 1) / IMAGE_SET_STEPS.length) * 90) + 5);
        const stepId = await this.startStep(task.id, i + 1, def.stepCode, {
          label: def.label,
          modelCode,
        });
        try {
          throwIfWorkflowTestFailure(def.stepCode);
          ctx = await runWithWorkflowProviderContext(
            { prisma: this.prisma, taskId: task.id, taskStepId: stepId },
            () => this.runStep(def.stepCode, ctx, modelCode, task),
          );
          ctx.stage = def.stepCode;
          await this.finishStep(stepId, { ok: true, summary: def.label });
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          await this.finishStep(stepId, { ok: false, summary: message });
          throw err;
        }
        await this.prisma.generationTask.update({
          where: { id: task.id },
          data: {
            progress,
            updatedAt: new Date(),
            outputData: asJson({
              context: ctx,
              stage: def.stepCode,
              stageLabel: def.label,
              stepsDone: i + 1,
              stepsTotal: IMAGE_SET_STEPS.length,
              resumedFromTaskId: resume.resumedFromTaskId,
              reusedStepCodes: resume.reusedStepCodes,
            }),
          },
        });
        await sleep(150);
      }

      const previewUrl =
        ctx.resultUrls?.[0] ||
        'https://images.unsplash.com/photo-1509440159596-0249088772ff?w=800&h=1000&fit=crop';
      const promptsReal = Boolean(ctx.groups?.length && !ctx.groupsMock);
      const imagesReal = Boolean((ctx.resultAssetIds?.length ?? 0) > 0 && !ctx.imagesMock);

      const outputData = {
        assetIds: ctx.resultAssetIds?.length
          ? ctx.resultAssetIds
          : [`asset_image_set_mock_${task.id.toString()}`],
        previewUrl,
        imageUrls: ctx.resultUrls ?? [],
        groups: ctx.groups,
        context: ctx,
        stage: 'succeeded',
        stageLabel: `完成（提示词${promptsReal ? '真' : '假'}/出图${imagesReal ? '真' : '假'} x${ctx.resultAssetIds?.length ?? 0}）`,
        mock: !(promptsReal || imagesReal),
        promptsReal,
        imagesReal,
        resumedFromTaskId: resume.resumedFromTaskId,
        reusedStepCodes: resume.reusedStepCodes,
        note: 'Listing image_set: Qwen A groups + reference image loop',
      };

      await completeTaskWithConsumedPoints(this.prisma, task.id, {
        status: 'succeeded',
        progress: 100,
        outputData: asJson(outputData),
        finishedAt: new Date(),
        updatedAt: new Date(),
      });
      await this.createWork(task);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await this.fail(task.id, 'IMAGE_SET_ERROR', message);
      await releaseFrozenPoints(this.prisma, task.id);
    }
  }

  private async runStep(
    stepCode: ImageSetStepCode,
    ctx: ImageSetContext,
    modelCode: string,
    task: GenerationTask,
  ): Promise<ImageSetContext> {
    switch (stepCode) {
      case 'validate_input':
        return {
          ...ctx,
          note: `products=${ctx.productAssetIds.length}; types=${ctx.imageTypes.join(',')}; platform=${ctx.platform}`,
        };
      case 'prompt_groups':
        return this.runPromptGroups(ctx);
      case 'loop_images':
        return this.runLoopImages(ctx, modelCode, task);
      case 'publish':
        return ctx;
      default:
        return ctx;
    }
  }

  private async runPromptGroups(ctx: ImageSetContext): Promise<ImageSetContext> {
    const imageTypes = ctx.imageTypes.slice(0, 14);
    const plan = await planListingPromptGroups({
      userPrompt: ctx.userPrompt,
      imageTypes,
      imageTypeInstructions: ctx.imageTypeInstructions,
      region: ctx.region,
      language: ctx.language,
      platform: ctx.platform,
      visualStyle: ctx.visualStyle,
      hasCharacterRef: ctx.characterAssetIds.length > 0,
    });
    console.log(
      `[image_set] prompt_groups mock=${plan.mock} count=${plan.groups.length} model=${plan.model}`,
    );
    return {
      ...ctx,
      imageTypes,
      groups: plan.groups,
      groupsMock: plan.mock,
      groupsModel: plan.model,
    };
  }

  private async runLoopImages(
    ctx: ImageSetContext,
    modelCode: string,
    task: GenerationTask,
  ): Promise<ImageSetContext> {
    const groups = ctx.groups ?? [];
    if (groups.length === 0) {
      throw new Error('No prompt groups to generate images');
    }

    // Resolve first product (and optional character) reference bytes
    let productRef: { bytes: Buffer; mimeType: string; url?: string } | null = null;
    try {
      const resolved = await resolveImageSource(
        this.prisma,
        task.userId,
        ctx.productAssetIds[0],
      );
      if (resolved.bytes) {
        productRef = {
          bytes: resolved.bytes,
          mimeType: resolved.mimeType,
          url: resolved.value,
        };
      }
    } catch (error) {
      console.warn(
        `[image_set] product ref resolve failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }

    const size = aspectRatioToImageSize(ctx.aspectRatio);
    const resultAssetIds: string[] = [];
    const resultUrls: string[] = [];
    let anyMock = false;

    for (let i = 0; i < groups.length; i += 1) {
      if (await this.isCancelled(task.id)) {
        throw new Error('task cancelled during loop_images');
      }
      const g = groups[i];
      const detail = [
        g.prompt,
        g.goal ? `图片目标：${g.goal}` : '',
        `图片类型：${g.imageType}`,
        `类别要求：${ctx.imageTypeInstructions[g.imageType] ?? g.imageType}`,
        `平台：${ctx.platform}`,
        `地区：${ctx.region}`,
        `语言：${ctx.language}`,
        `风格：${ctx.visualStyle}`,
        '严格参考产品参考图保持产品识别一致。',
      ]
        .filter(Boolean)
        .join('\n');

      const gen = await generateViralCopyImage({
        kind: 'product_sheet',
        detail,
        preferredModelCode: modelCode,
        nsfw: ctx.nsfw,
        size,
        reference: productRef,
        systemPrompt:
          '你是电商商品套图绘图助手。按用户给出的分组绘图提示词生成一张商业电商图片；保持产品外观与参考图一致；可见文字使用指定语言；不要编造未提供的功效或认证。',
        logTag: 'image_set',
      });
      anyMock = anyMock || Boolean(gen.mock);
      const stored = await ingestOrKeepUrl(this.prisma, {
        userId: task.userId,
        taskId: task.id,
        featureCode: 'image_set',
        sourceUrl: gen.url,
      });
      resultAssetIds.push(stored.assetId);
      resultUrls.push(stored.previewUrl);

      // Progress within step
      const partial = 40 + Math.round(((i + 1) / groups.length) * 50);
      await this.prisma.generationTask.update({
        where: { id: task.id },
        data: {
          progress: Math.min(95, partial),
          updatedAt: new Date(),
          outputData: asJson({
            context: {
              ...ctx,
              resultAssetIds,
              resultUrls,
              imagesMock: anyMock,
            },
            stage: 'loop_images',
            stageLabel: `生图 ${i + 1}/${groups.length}: ${g.imageType}`,
          }),
        },
      });
    }

    console.log(
      `[image_set] loop_images count=${resultAssetIds.length} mock=${anyMock}`,
    );

    return {
      ...ctx,
      resultAssetIds,
      resultUrls,
      imagesMock: anyMock,
    };
  }

  private async startStep(
    taskId: bigint,
    stepNo: number,
    stepCode: string,
    input: Record<string, unknown>,
  ) {
    const now = new Date();
    const id = nextSnowflakeId();
    await this.prisma.taskStep.create({
      data: {
        id,
        taskId,
        stepNo,
        stepCode,
        status: 'running',
        inputData: asJson(input),
        estimatedPoints: 0n,
        consumedPoints: 0n,
        retryCount: 0,
        maxRetries: 3,
        startedAt: now,
        createdAt: now,
        updatedAt: now,
      },
    });
    return id;
  }

  private async finishStep(stepId: bigint, result: { ok: boolean; summary: string }) {
    const now = new Date();
    await this.prisma.taskStep.update({
      where: { id: stepId },
      data: {
        status: result.ok ? 'succeeded' : 'failed',
        outputData: asJson(result),
        finishedAt: now,
        updatedAt: now,
        errorMessage: result.ok ? null : result.summary,
      },
    });
  }

  private async createWork(task: GenerationTask) {
    const existing = await this.prisma.work.findFirst({
      where: { taskId: task.id, deletedAt: null },
    });
    if (existing) return;
    const now = new Date();
    await this.prisma.work.create({
      data: {
        id: nextSnowflakeId(),
        userId: task.userId,
        taskId: task.id,
        workType: 'image_set',
        title: 'image_set result',
        visibility: 'private',
        status: 'ready',
        createdAt: now,
        updatedAt: now,
      },
    });
  }

  private async isCancelled(taskId: bigint) {
    const fresh = await this.prisma.generationTask.findUnique({
      where: { id: taskId },
      select: { status: true },
    });
    return fresh?.status === 'cancelled';
  }

  private async fail(taskId: bigint, errorCode: string, errorMessage: string) {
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
}
