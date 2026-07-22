import type { GenerationTask, Prisma, PrismaClient } from '@shopagent/database';
import { nextSnowflakeId } from '../id.util';
import { completeTaskWithConsumedPoints, releaseFrozenPoints } from '../credits/ledger';
import { ingestOrKeepUrl } from '../storage/result-ingest';
import { resolveImageSource } from '../viral-copy/media-access';
import { generateViralCopyImage } from '../viral-copy/providers/image-gen';
import { prepareWorkflowResume, throwIfWorkflowTestFailure } from '../workflow/resume';
import { runWithWorkflowProviderContext } from '../provider/workflow-execution';
import { composeTryOnPrompt } from './try-on-qwen';
import {
  TRY_ON_STEPS,
  aspectRatioToImageSize,
  buildOrderedRefLabels,
  createInitialTryOnContext,
  type TryOnContext,
  type TryOnStepCode,
} from './types';

function asJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * Virtual try-on:
 * validate → Qwen A compose prompt → reference image gen (model as primary ref) → publish
 */
export class TryOnOrchestrator {
  constructor(private readonly prisma: PrismaClient) {}

  async execute(task: GenerationTask, modelCode: string) {
    const input = (task.inputData ?? {}) as Record<string, unknown>;
    const resume = await prepareWorkflowResume({
      prisma: this.prisma,
      task,
      steps: TRY_ON_STEPS,
      initialContext: createInitialTryOnContext(input),
      modelCode,
    });
    let ctx = resume.context;

    if (ctx.modelAssetIds.length !== 1) {
      await this.fail(task.id, 'VALIDATION_ERROR', '模特图必须且只能上传一张');
      await releaseFrozenPoints(this.prisma, task.id);
      return;
    }
    if (ctx.clothingAssetIds.length === 0) {
      await this.fail(task.id, 'VALIDATION_ERROR', '请至少上传一张服装图');
      await releaseFrozenPoints(this.prisma, task.id);
      return;
    }
    if (ctx.accessoryAssetIds.length === 0) {
      await this.fail(task.id, 'VALIDATION_ERROR', '请至少上传一张配饰图');
      await releaseFrozenPoints(this.prisma, task.id);
      return;
    }
    if (ctx.clothingAssetIds.length + ctx.accessoryAssetIds.length > 8) {
      await this.fail(task.id, 'VALIDATION_ERROR', '服装图和配饰图合计最多上传八张');
      await releaseFrozenPoints(this.prisma, task.id);
      return;
    }
    if (ctx.backgroundAssetIds.length > 1) {
      await this.fail(task.id, 'VALIDATION_ERROR', '试衣参考素材数量超过页面限制');
      await releaseFrozenPoints(this.prisma, task.id);
      return;
    }

    await this.prisma.generationTask.update({
      where: { id: task.id },
      data: {
        status: 'running',
        progress: Math.min(95, Math.round((resume.startIndex / TRY_ON_STEPS.length) * 90) + 5),
        startedAt: task.startedAt ?? new Date(),
        updatedAt: new Date(),
        outputData: asJson({
          context: ctx,
          stage: ctx.stage ?? 'validate_input',
          stageLabel:
            resume.startIndex > 0
              ? `从失败步骤续跑（已复用 ${resume.startIndex}/${TRY_ON_STEPS.length}）`
              : '准备执行',
          stepsDone: resume.startIndex,
          stepsTotal: TRY_ON_STEPS.length,
          resumedFromTaskId: resume.resumedFromTaskId,
          reusedStepCodes: resume.reusedStepCodes,
        }),
      },
    });

    try {
      for (let i = resume.startIndex; i < TRY_ON_STEPS.length; i += 1) {
        if (await this.isCancelled(task.id)) {
          await releaseFrozenPoints(this.prisma, task.id);
          return;
        }
        const def = TRY_ON_STEPS[i];
        const progress = Math.min(95, Math.round(((i + 1) / TRY_ON_STEPS.length) * 90) + 5);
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
              stepsTotal: TRY_ON_STEPS.length,
              resumedFromTaskId: resume.resumedFromTaskId,
              reusedStepCodes: resume.reusedStepCodes,
            }),
          },
        });
        await sleep(120);
      }

      const previewUrl =
        ctx.resultUrl ||
        'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=800&h=1000&fit=crop';
      const promptReal = Boolean(ctx.composedPrompt && !ctx.promptMock);
      const imageReal = Boolean(ctx.resultAssetId && !ctx.imageMock);

      const outputData = {
        assetIds: ctx.resultAssetId
          ? [ctx.resultAssetId]
          : [`asset_try_on_mock_${task.id.toString()}`],
        previewUrl,
        composedPrompt: ctx.composedPrompt,
        context: ctx,
        stage: 'succeeded',
        stageLabel: `完成（提示词${promptReal ? '真' : '假'}/出图${imageReal ? '真' : '假'}）`,
        mock: !(promptReal || imageReal),
        promptReal,
        imageReal,
        resumedFromTaskId: resume.resumedFromTaskId,
        reusedStepCodes: resume.reusedStepCodes,
        note: 'try_on: Qwen A + reference image gen',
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
      await this.fail(task.id, 'TRY_ON_ERROR', message);
      await releaseFrozenPoints(this.prisma, task.id);
    }
  }

  private async runStep(
    stepCode: TryOnStepCode,
    ctx: TryOnContext,
    modelCode: string,
    task: GenerationTask,
  ): Promise<TryOnContext> {
    switch (stepCode) {
      case 'validate_input': {
        const { description } = buildOrderedRefLabels(ctx);
        return {
          ...ctx,
          note: `models=${ctx.modelAssetIds.length}; clothing=${ctx.clothingAssetIds.length}; bg=${ctx.backgroundAssetIds.length}; ${description}`,
        };
      }
      case 'compose_prompt':
        return this.runComposePrompt(ctx);
      case 'generate_image':
        return this.runGenerateImage(ctx, modelCode, task);
      case 'publish':
        return ctx;
      default:
        return ctx;
    }
  }

  private async runComposePrompt(ctx: TryOnContext): Promise<TryOnContext> {
    const { description } = buildOrderedRefLabels(ctx);
    const result = await composeTryOnPrompt({
      refDescription: description,
      requirements: [
        ctx.requirements,
        ctx.pose ? `姿势：${ctx.pose}` : '',
        ctx.backgroundEnv ? `背景环境：${ctx.backgroundEnv}` : '',
      ]
        .filter(Boolean)
        .join('；'),
      backgroundEnv: ctx.backgroundEnv,
      pose: ctx.pose,
    });
    console.log(`[try_on] compose_prompt mock=${result.mock} model=${result.model}`);
    return {
      ...ctx,
      composedPrompt: result.prompt,
      promptMock: result.mock,
      promptModel: result.model,
    };
  }

  private async runGenerateImage(
    ctx: TryOnContext,
    modelCode: string,
    task: GenerationTask,
  ): Promise<TryOnContext> {
    if (!ctx.composedPrompt?.trim()) {
      throw new Error('composed prompt missing');
    }

    // The edit model must see both the person and the actual garments. Passing only
    // the person image makes the prompt aware of a generic "clothing reference" but
    // gives the image model no visual garment details to reproduce.
    const { orderedAssetIds, description } = buildOrderedRefLabels(ctx);
    const references: Array<{ bytes: Buffer; mimeType: string; url?: string }> = [];
    for (let index = 0; index < orderedAssetIds.length; index += 1) {
      const assetId = orderedAssetIds[index];
      const resolved = await resolveImageSource(this.prisma, task.userId, assetId);
      if (!resolved.bytes?.length) {
        throw new Error(`try_on reference bytes unavailable: ${assetId}`);
      }
      references.push({
        bytes: resolved.bytes,
        mimeType: resolved.mimeType,
        url: resolved.value,
      });
    }

    // Optionally mention clothing count in detail
    const detail = [
      ctx.composedPrompt,
      '',
      `参考图顺序：${description}。`,
      '必须把服装参考图中的具体服装穿到角色参考图的人物身上；替换人物原有同类服装，不得保留原外套来代替目标服装。',
      '严格保留目标服装的颜色、条纹/印花、领型、纽扣、口袋、长度和面料质感。',
      `共有角色参考 ${ctx.modelAssetIds.length} 张、服装参考 ${ctx.clothingAssetIds.length} 张` +
        (ctx.accessoryAssetIds.length ? `、配饰参考 ${ctx.accessoryAssetIds.length} 张` : '') +
        (ctx.backgroundAssetIds.length ? `、背景 ${ctx.backgroundAssetIds.length} 张` : '') +
        '。',
      '保持人物身份与服装材质细节一致，画面自然完整。',
    ].join('\n');

    const gen = await generateViralCopyImage({
      kind: 'character_sheet',
      detail,
      preferredModelCode: modelCode,
      nsfw: ctx.nsfw,
      size: aspectRatioToImageSize(ctx.aspectRatio),
      references,
      requireReferenceEdit: true,
      systemPrompt:
        '你是虚拟试衣绘图助手。角色图用于保持人物身份；服装图是必须穿到人物身上的目标商品；配饰图必须佩戴到对应位置；背景图用于替换画面环境。替换人物原有同类服装，精确保留商品颜色、图案、版型与结构细节，同时保持人物身份、姿势和身体结构自然。',
      logTag: 'try_on',
    });

    const stored = await ingestOrKeepUrl(this.prisma, {
      userId: task.userId,
      taskId: task.id,
      featureCode: 'try_on',
      sourceUrl: gen.url,
    });

    console.log(`[try_on] generate_image mock=${Boolean(gen.mock)} channel=${gen.channel}`);

    return {
      ...ctx,
      resultAssetId: stored.assetId,
      resultUrl: stored.previewUrl,
      imageMock: Boolean(gen.mock),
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
        workType: 'try_on',
        title: 'try_on result',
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
