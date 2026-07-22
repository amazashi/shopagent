import type { GenerationTask, Prisma, PrismaClient } from '@shopagent/database';
import { nextSnowflakeId } from '../id.util';
import { completeTaskWithConsumedPoints, releaseFrozenPoints } from '../credits/ledger';
import { ingestLocalFile, ingestOrKeepUrl } from '../storage/result-ingest';
import {
  cleanupWorkDir,
  concatVideoUrls,
  extractLastFrameFromVideoUrl,
  isFfmpegAvailable,
} from './ffmpeg-concat';
import { resolveImageSource } from './media-access';
import {
  getViralCreatePrompt,
  withCreateSeedanceAnnex,
} from './prompts/create-appendix';
import { generateViralCopyImage } from './providers/image-gen';
import { generateViralCopyVideo } from './providers/video-gen';
import {
  planCreateCharacterPromptWithQwenB,
  planCreateScriptWithQwenA,
} from './providers/create-qwen';
import {
  createInitialViralCreateContext,
  VIRAL_CREATE_STEPS,
  type ViralCreateContext,
  type ViralCreateStepCode,
} from './create-types';
import {
  persistWorkflowCheckpoint,
  prepareWorkflowResume,
  throwIfWorkflowTestCheckpointFailure,
  throwIfWorkflowTestFailure,
} from '../workflow/resume';
import { runWithWorkflowProviderContext } from '../provider/workflow-execution';

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function asJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

const FALLBACK_D =
  '根据输入的产品参考图，生成标准化产品设定图：主图+辅助视图+细节特写，简约纯色背景，写实准确。';
const FALLBACK_E =
  '根据输入的角色参考图，生成标准化角色设定图：全身主图+辅助视图+细节特写，识别特征一致。';
const FALLBACK_F =
  '根据产品图、角色图与分镜脚本，生成专业分镜脚本图，多格镜头排版清晰，可指导视频生成。';

/**
 * Viral create multi-step orchestrator (Create Video).
 * Diagram: product photos → product/character sheets → Qwen A script → storyboard loop → FFmpeg.
 * No original video upload.
 */
export class ViralCreateOrchestrator {
  constructor(private readonly prisma: PrismaClient) {}

  async execute(task: GenerationTask, modelCode: string) {
    const input = (task.inputData ?? {}) as Record<string, unknown>;
    const resume = await prepareWorkflowResume({
      prisma: this.prisma,
      task,
      steps: VIRAL_CREATE_STEPS,
      initialContext: createInitialViralCreateContext(input),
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

    await this.prisma.generationTask.update({
      where: { id: task.id },
      data: {
        status: 'running',
        progress: Math.min(
          95,
          Math.round((resume.startIndex / VIRAL_CREATE_STEPS.length) * 90) + 5,
        ),
        startedAt: task.startedAt ?? new Date(),
        updatedAt: new Date(),
        outputData: asJson({
          context: ctx,
          stage: ctx.stage ?? 'validate_input',
          stageLabel:
            resume.startIndex > 0
              ? `从失败步骤续跑（已复用 ${resume.startIndex}/${VIRAL_CREATE_STEPS.length}）`
              : '准备执行',
          stepsTotal: VIRAL_CREATE_STEPS.length,
          stepsDone: resume.startIndex,
          resumedFromTaskId: resume.resumedFromTaskId,
          reusedStepCodes: resume.reusedStepCodes,
        }),
      },
    });

    try {
      for (let i = resume.startIndex; i < VIRAL_CREATE_STEPS.length; i += 1) {
        if (await this.isCancelled(task.id)) {
          await releaseFrozenPoints(this.prisma, task.id);
          return;
        }

        const def = VIRAL_CREATE_STEPS[i];
        const progress = Math.min(95, Math.round(((i + 1) / VIRAL_CREATE_STEPS.length) * 90) + 5);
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
        } catch (stepError) {
          const message = stepError instanceof Error ? stepError.message : String(stepError);
          await this.finishStep(stepId, { ok: false, summary: message });
          throw stepError;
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
              stepsTotal: VIRAL_CREATE_STEPS.length,
              stepsDone: i + 1,
              resumedFromTaskId: resume.resumedFromTaskId,
              reusedStepCodes: resume.reusedStepCodes,
            }),
          },
        });

        await sleep(200);
      }

      const previewUrl =
        ctx.finalUrl ||
        ctx.clipUrls?.[0] ||
        ctx.storyboardImageUrls?.[0] ||
        ctx.productSheetUrl ||
        'https://images.unsplash.com/photo-1612872087720-bb876e2e67d1?w=800&h=1000&fit=crop';

      const scriptReal = Boolean(ctx.script && !ctx.script.mock);
      const productImageReal = Boolean(ctx.productSheetAssetId && !ctx.productSheetMock);
      const characterImageReal = Boolean(
        (ctx.characterSheetAssetIds?.length ?? 0) > 0 && !ctx.characterSheetMock,
      );
      const storyboardReal = Boolean(
        (ctx.storyboardImageAssetIds?.length ?? 0) > 0 && !ctx.storyboardImageMock,
      );
      const videoReal = Boolean((ctx.clipAssetIds?.length ?? 0) > 0 && !ctx.clipMock);
      const concatReal = Boolean(ctx.finalAssetId && !ctx.finalMock);
      const anyImageReal = productImageReal || characterImageReal || storyboardReal;

      const outputData = {
        assetIds: ctx.finalAssetId
          ? [ctx.finalAssetId]
          : ctx.clipAssetIds?.length
            ? ctx.clipAssetIds
            : ctx.productSheetAssetId
              ? [ctx.productSheetAssetId]
              : [`asset_viral_create_mock_${task.id.toString()}`],
        previewUrl,
        context: ctx,
        stage: 'succeeded',
        stageLabel: `完成（脚本${scriptReal ? '真' : '假'}/图${anyImageReal ? '真' : '假'}/视频${videoReal ? '真' : '假'}/拼接${concatReal ? '真' : '假'}）`,
        mock: !(scriptReal || anyImageReal || videoReal || concatReal),
        scriptReal,
        productImageReal,
        characterImageReal,
        storyboardReal,
        videoReal,
        concatReal,
        resumedFromTaskId: resume.resumedFromTaskId,
        reusedStepCodes: resume.reusedStepCodes,
        note: 'Viral create pipeline (no source video). Appendix 视频爆款生成 A–F.',
      };

      await completeTaskWithConsumedPoints(this.prisma, task.id, {
        status: 'succeeded',
        progress: 100,
        outputData: asJson(outputData),
        finishedAt: new Date(),
        updatedAt: new Date(),
      });
      await this.createWork(task, 'viral_create');
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await this.fail(task.id, 'VIRAL_CREATE_ERROR', message);
      await releaseFrozenPoints(this.prisma, task.id);
    }
  }

  private async runStep(
    stepCode: ViralCreateStepCode,
    ctx: ViralCreateContext,
    modelCode: string,
    task: GenerationTask,
  ): Promise<ViralCreateContext> {
    switch (stepCode) {
      case 'validate_input':
        return {
          ...ctx,
          note: `validated products=${ctx.productAssetIds.length}; characters=${ctx.characterAssetIds.length}; disableChars=${ctx.disableCharacters}; duration=${ctx.targetDurationSec}s`,
        };
      case 'product_sheet':
        return this.runProductSheet(ctx, modelCode, task);
      case 'character_branch':
        return this.runCharacterBranch(ctx, modelCode, task);
      case 'script_plan':
        return this.runScriptPlan(ctx, modelCode);
      case 'storyboard_loop':
        return this.runStoryboardLoop(ctx, modelCode, task);
      case 'concat_publish':
        return this.runConcatPublish(ctx, task);
      default:
        return ctx;
    }
  }

  private async runProductSheet(
    ctx: ViralCreateContext,
    modelCode: string,
    task: GenerationTask,
  ): Promise<ViralCreateContext> {
    const productId = ctx.productAssetIds[0];
    let ref: { bytes?: Buffer; mimeType: string } | null = null;
    try {
      const resolved = await resolveImageSource(this.prisma, task.userId, productId);
      ref = { bytes: resolved.bytes, mimeType: resolved.mimeType };
    } catch (error) {
      console.warn(
        `[viral_create] product ref resolve failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }

    const gen = await generateViralCopyImage({
      kind: 'product_sheet',
      detail: [
        `产品卖点/信息：${ctx.userPrompt}`,
        `投放地区：${ctx.region}`,
        `视频类型：${ctx.videoType ?? ''}`,
        '请严格参考输入的产品参考图生成标准化产品设定板。',
      ].join('\n'),
      videoModelCode: modelCode,
      nsfw: ctx.nsfw,
      reference: ref?.bytes ? { bytes: ref.bytes, mimeType: ref.mimeType } : null,
      systemPrompt: getViralCreatePrompt('D', FALLBACK_D),
      applySeedanceAnnex: withCreateSeedanceAnnex,
      logTag: 'viral_create',
    });

    const stored = await ingestOrKeepUrl(this.prisma, {
      userId: task.userId,
      taskId: task.id,
      featureCode: 'viral_create_product_sheet',
      sourceUrl: gen.url,
    });

    console.log(
      `[viral_create] product_sheet mock=${Boolean(gen.mock)} channel=${gen.channel}`,
    );

    return {
      ...ctx,
      productSheetAssetId: stored.assetId,
      productSheetUrl: stored.previewUrl,
      productSheetMock: Boolean(gen.mock),
      imagePipelineNote: gen.mock
        ? 'product sheet mock'
        : `product sheet via ${gen.channel}/${gen.model}`,
    };
  }

  private async runCharacterBranch(
    ctx: ViralCreateContext,
    modelCode: string,
    task: GenerationTask,
  ): Promise<ViralCreateContext> {
    // 禁用角色 → 跳过
    if (ctx.disableCharacters) {
      console.log('[viral_create] character_branch skipped (disableCharacters)');
      return {
        ...ctx,
        characterSheetAssetIds: [],
        characterSheetUrls: [],
        characterSheetMock: false,
        characterPlan: { count: 0, prompts: [], mock: false },
      };
    }

    // 用户上传角色图 → 附录 E 标准化设定图
    if (ctx.characterAssetIds.length > 0) {
      const sheetIds: string[] = [];
      const sheetUrls: string[] = [];
      let anyMock = false;
      for (let idx = 0; idx < Math.min(ctx.characterAssetIds.length, 4); idx += 1) {
        const refId = ctx.characterAssetIds[idx];
        let ref: { bytes?: Buffer; mimeType: string } | null = null;
        try {
          const resolved = await resolveImageSource(this.prisma, task.userId, refId);
          ref = { bytes: resolved.bytes, mimeType: resolved.mimeType };
        } catch {
          // optional
        }
        const gen = await generateViralCopyImage({
          kind: 'character_sheet',
          detail: [
            `角色参考图 ${idx + 1}`,
            `投放地区：${ctx.region}`,
            `产品：${ctx.userPrompt}`,
            '请严格参考输入角色图生成标准化角色设定板。',
          ].join('\n'),
          videoModelCode: modelCode,
          nsfw: ctx.nsfw,
          reference: ref?.bytes ? { bytes: ref.bytes, mimeType: ref.mimeType } : null,
          systemPrompt: getViralCreatePrompt('E', FALLBACK_E),
          applySeedanceAnnex: withCreateSeedanceAnnex,
          logTag: 'viral_create',
        });
        anyMock = anyMock || Boolean(gen.mock);
        const stored = await ingestOrKeepUrl(this.prisma, {
          userId: task.userId,
          taskId: task.id,
          featureCode: 'viral_create_character_sheet',
          sourceUrl: gen.url,
        });
        sheetIds.push(stored.assetId);
        sheetUrls.push(stored.previewUrl);
      }
      return {
        ...ctx,
        characterSheetAssetIds: sheetIds,
        characterSheetUrls: sheetUrls,
        characterSheetMock: anyMock,
        characterPlan: { count: sheetIds.length, prompts: [], mock: true },
      };
    }

    // 无角色图 → Qwen B 提示词 + 文生图（Seedance 时附 C）
    const plan = await planCreateCharacterPromptWithQwenB({
      userPrompt: ctx.userPrompt,
      region: ctx.region,
      language: ctx.language,
      videoType: ctx.videoType,
      productSheetNote: ctx.productSheetUrl
        ? `产品设定图：${ctx.productSheetUrl}`
        : '已提供产品参考图',
    });
    console.log(`[viral_create] character qwenB mock=${plan.mock} model=${plan.model}`);

    const gen = await generateViralCopyImage({
      kind: 'character_sheet',
      detail: plan.prompt,
      videoModelCode: modelCode,
      nsfw: ctx.nsfw,
      reference: null,
      systemPrompt:
        '你是角色设定图生成器。严格按照用户给出的设定图提示词出图；保持固定设定图版式；不得添加冲突的画风说明。',
      applySeedanceAnnex: withCreateSeedanceAnnex,
      logTag: 'viral_create',
    });

    const stored = await ingestOrKeepUrl(this.prisma, {
      userId: task.userId,
      taskId: task.id,
      featureCode: 'viral_create_character_sheet',
      sourceUrl: gen.url,
    });

    return {
      ...ctx,
      characterPlan: {
        count: 1,
        prompts: [plan.prompt],
        model: plan.model,
        mock: plan.mock,
      },
      characterSheetAssetIds: [stored.assetId],
      characterSheetUrls: [stored.previewUrl],
      characterSheetMock: Boolean(gen.mock),
    };
  }

  private async runScriptPlan(
    ctx: ViralCreateContext,
    modelCode: string,
  ): Promise<ViralCreateContext> {
    const result = await planCreateScriptWithQwenA({
      userPrompt: ctx.userPrompt,
      region: ctx.region,
      language: ctx.language,
      videoModelCode: modelCode,
      targetDurationSec: ctx.targetDurationSec,
      videoType: ctx.videoType,
      visualStyle: ctx.visualStyle,
      hasBgm: ctx.hasBgm,
      disableCharacters: ctx.disableCharacters,
      productSheetNote: ctx.productSheetUrl
        ? `已生成产品设定图：${ctx.productSheetUrl}`
        : '已提供产品参考图',
      characterSheetNote:
        ctx.disableCharacters || !(ctx.characterSheetUrls?.length)
          ? '无角色'
          : `已生成角色设定图 ${ctx.characterSheetUrls.length} 张`,
    });
    console.log(
      `[viral_create] script_plan mock=${result.mock} groups=${result.groups.length} model=${result.model}`,
    );
    return {
      ...ctx,
      script: {
        globalIntro: result.globalIntro,
        groups: result.groups,
        model: result.model,
        mock: result.mock,
        rawText: result.rawText,
      },
    };
  }

  private async runStoryboardLoop(
    ctx: ViralCreateContext,
    modelCode: string,
    task: GenerationTask,
  ): Promise<ViralCreateContext> {
    const groups = ctx.script?.groups ?? [];
    const n = Math.max(1, groups.length || 1);
    const maxGroups = Math.min(
      n,
      Math.max(1, Number(process.env.VIRAL_CREATE_MAX_VIDEO_GROUPS ?? process.env.VIRAL_COPY_MAX_VIDEO_GROUPS ?? 3)),
    );

    let productRef: { bytes: Buffer; mimeType: string } | null = null;
    if (ctx.productAssetIds[0]) {
      try {
        const resolved = await resolveImageSource(
          this.prisma,
          task.userId,
          ctx.productAssetIds[0],
        );
        if (resolved.bytes) productRef = { bytes: resolved.bytes, mimeType: resolved.mimeType };
      } catch {
        // optional
      }
    }

    const restoredStoryboardCount = Math.min(
      ctx.storyboardImageAssetIds?.length ?? 0,
      ctx.storyboardImageUrls?.length ?? 0,
      n,
    );
    const storyboardIds = (ctx.storyboardImageAssetIds ?? []).slice(0, restoredStoryboardCount);
    const storyboardUrls = (ctx.storyboardImageUrls ?? []).slice(0, restoredStoryboardCount);
    let storyboardMock = Boolean(ctx.storyboardImageMock);
    const systemF = getViralCreatePrompt('F', FALLBACK_F);

    for (let i = restoredStoryboardCount; i < n; i += 1) {
      const group = groups[i];
      const detail = [
        `### 全局统一说明\n${ctx.script?.globalIntro ?? ''}`,
        `### 第${i + 1}组\n${group?.script ?? group?.tableMarkdown ?? ''}`,
        `产品设定图：${ctx.productSheetUrl ?? '见产品参考图'}`,
        `角色设定图：${(ctx.characterSheetUrls ?? []).join(', ') || '无'}`,
        `目标画风：${ctx.visualStyle ?? ''}`,
        `投放语言：${ctx.language}`,
      ].join('\n\n');

      const gen = await generateViralCopyImage({
        kind: 'storyboard',
        detail,
        videoModelCode: modelCode,
        nsfw: ctx.nsfw,
        reference: productRef,
        systemPrompt: systemF,
        applySeedanceAnnex: withCreateSeedanceAnnex,
        logTag: 'viral_create',
      });
      storyboardMock = storyboardMock || Boolean(gen.mock);
      const stored = await ingestOrKeepUrl(this.prisma, {
        userId: task.userId,
        taskId: task.id,
        featureCode: 'viral_create_storyboard',
        sourceUrl: gen.url,
      });
      storyboardIds.push(stored.assetId);
      storyboardUrls.push(stored.previewUrl);
      const checkpointContext: ViralCreateContext = {
        ...ctx,
        storyboardImageAssetIds: storyboardIds,
        storyboardImageUrls: storyboardUrls,
        storyboardImageMock: storyboardMock,
      };
      await persistWorkflowCheckpoint({
        prisma: this.prisma,
        taskId: task.id,
        context: checkpointContext,
        progress: 5 + ((4 + storyboardIds.length / (n + maxGroups)) / VIRAL_CREATE_STEPS.length) * 90,
        stageLabel: `分镜图 ${storyboardIds.length}/${n}`,
        stepsDone: 4,
        stepsTotal: VIRAL_CREATE_STEPS.length,
        details: {
          storyboardImagesDone: storyboardIds.length,
          storyboardImagesTotal: n,
          videoGroupsDone: ctx.clipAssetIds?.length ?? 0,
          videoGroupsTotal: maxGroups,
        },
      });
      throwIfWorkflowTestCheckpointFailure('storyboard_image', storyboardIds.length);
    }

    const restoredClipCount = Math.min(
      ctx.clipAssetIds?.length ?? 0,
      ctx.clipUrls?.length ?? 0,
      maxGroups,
    );
    const clipAssetIds = (ctx.clipAssetIds ?? []).slice(0, restoredClipCount);
    const clipUrls = (ctx.clipUrls ?? []).slice(0, restoredClipCount);
    const bridgeFrameAssetIds = [...(ctx.bridgeFrameAssetIds ?? [])];
    const bridgeFrameUrls = [...(ctx.bridgeFrameUrls ?? [])];
    let clipMock = Boolean(ctx.clipMock);
    let bridgeCount = ctx.bridgeFrameCount ?? bridgeFrameAssetIds.length;
    const bridgeEnabled = process.env.VIRAL_COPY_BRIDGE_I2V !== 'false';
    const refUrls = [
      ...(ctx.productSheetUrl ? [ctx.productSheetUrl] : []),
      ...(ctx.characterSheetUrls ?? []),
    ].filter((u) => /^https?:\/\//i.test(u));

    let prevLastFrameUrl =
      restoredClipCount > 0
        ? [...bridgeFrameUrls].reverse().find((url) => /^https?:\/\//i.test(url))
        : undefined;

    for (let i = restoredClipCount; i < maxGroups; i += 1) {
      if (await this.isCancelled(task.id)) {
        throw new Error('task cancelled during storyboard_loop');
      }
      const group = groups[i];
      const storyboardUrl = storyboardUrls[i];
      const useBridge = Boolean(prevLastFrameUrl && bridgeEnabled && i > 0);
      const videoPrompt = [
        ctx.script?.globalIntro?.slice(0, 800) ?? '',
        `视觉风格：${ctx.visualStyle ?? ''}`,
        useBridge
          ? `第${i + 1}组分镜（承接上一组尾帧，镜头与主体连续）：`
          : `第${i + 1}组分镜：`,
        (group?.script ?? group?.tableMarkdown ?? '').slice(0, 1500),
        `投放语言：${ctx.language}`,
        `产品：${ctx.userPrompt.slice(0, 300)}`,
      ]
        .filter(Boolean)
        .join('\n');

      const mediaForClip = useBridge
        ? []
        : [
            ...(storyboardUrl && /^https?:\/\//i.test(storyboardUrl) ? [storyboardUrl] : []),
            ...refUrls,
          ].slice(0, 4);

      const video = await generateViralCopyVideo({
        videoModelCode: modelCode,
        prompt: videoPrompt,
        referenceImageUrls: mediaForClip,
        firstFrameUrl: useBridge ? prevLastFrameUrl : undefined,
        preferMode: useBridge ? 'i2v' : undefined,
        durationSec: Math.min(12, Math.max(3, group?.durationSec ?? 5)),
        resolution: ctx.resolution ?? '720p',
        aspectRatio: ctx.aspectRatio ?? '9:16',
        seed: ctx.seed + i,
        requestKeySuffix: `group:${i}`,
      });
      clipMock = clipMock || Boolean(video.mock);
      const stored = await ingestOrKeepUrl(this.prisma, {
        userId: task.userId,
        taskId: task.id,
        featureCode: 'viral_create_clip',
        sourceUrl: video.url,
      });
      clipAssetIds.push(stored.assetId);
      clipUrls.push(stored.previewUrl);

      prevLastFrameUrl = undefined;
      if (
        bridgeEnabled &&
        !video.mock &&
        i < maxGroups - 1 &&
        stored.previewUrl &&
        (/^https?:\/\//i.test(stored.previewUrl) || stored.previewUrl.startsWith('file://'))
      ) {
        let frameWorkDir: string | undefined;
        try {
          const frame = await extractLastFrameFromVideoUrl(stored.previewUrl);
          frameWorkDir = frame.workDir;
          const bridge = await ingestLocalFile(this.prisma, {
            userId: task.userId,
            taskId: task.id,
            featureCode: 'viral_create_bridge_frame',
            filePath: frame.jpegPath,
            mimeType: 'image/jpeg',
          });
          if (/^https?:\/\//i.test(bridge.previewUrl)) {
            prevLastFrameUrl = bridge.previewUrl;
            bridgeFrameAssetIds.push(bridge.assetId);
            bridgeFrameUrls.push(bridge.previewUrl);
            bridgeCount += 1;
            console.log(
              `[viral_create] bridge frame after group ${i + 1} → ${bridge.previewUrl.slice(0, 120)}`,
            );
          }
        } catch (frameErr) {
          const msg = frameErr instanceof Error ? frameErr.message : String(frameErr);
          console.warn(
            `[viral_create] bridge frame extract failed after group ${i + 1}: ${msg} (next group falls back to storyboard refs)`,
          );
        } finally {
          if (process.env.VIRAL_COPY_KEEP_FFMPEG_WORKDIR !== 'true') {
            await cleanupWorkDir(frameWorkDir);
          }
        }
      }

      const checkpointContext: ViralCreateContext = {
        ...ctx,
        storyboardImageAssetIds: storyboardIds,
        storyboardImageUrls: storyboardUrls,
        storyboardImageMock: storyboardMock,
        clipAssetIds,
        clipUrls,
        clipMock,
        bridgeFrameAssetIds,
        bridgeFrameUrls,
        bridgeFrameCount: bridgeCount,
      };
      await persistWorkflowCheckpoint({
        prisma: this.prisma,
        taskId: task.id,
        context: checkpointContext,
        progress: 5 + ((4 + (n + clipAssetIds.length) / (n + maxGroups)) / VIRAL_CREATE_STEPS.length) * 90,
        stageLabel: `分组视频 ${clipAssetIds.length}/${maxGroups}`,
        stepsDone: 4,
        stepsTotal: VIRAL_CREATE_STEPS.length,
        details: {
          storyboardImagesDone: storyboardIds.length,
          storyboardImagesTotal: n,
          videoGroupsDone: clipAssetIds.length,
          videoGroupsTotal: maxGroups,
        },
      });
      throwIfWorkflowTestCheckpointFailure('storyboard_video', clipAssetIds.length);
    }

    console.log(
      `[viral_create] storyboard_loop groups=${n} videoGroups=${maxGroups} sbMock=${storyboardMock} clipMock=${clipMock} bridgeFrames=${bridgeCount}`,
    );

    return {
      ...ctx,
      storyboardImageAssetIds: storyboardIds,
      storyboardImageUrls: storyboardUrls,
      storyboardImageMock: storyboardMock,
      clipAssetIds,
      clipUrls,
      clipMock,
      bridgeFrameAssetIds,
      bridgeFrameUrls,
      bridgeFrameCount: bridgeCount,
      videoPipelineNote: clipMock
        ? 'video clips mock'
        : `video clips x${maxGroups} real (DashScope)${bridgeCount > 0 ? `; i2v bridge x${bridgeCount}` : ''}`,
    };
  }

  private async runConcatPublish(
    ctx: ViralCreateContext,
    task: GenerationTask,
  ): Promise<ViralCreateContext> {
    const usableUrls = (ctx.clipUrls ?? []).filter(
      (u) =>
        typeof u === 'string' &&
        u.length > 0 &&
        !u.includes('unsplash.com') &&
        (/^https?:\/\//i.test(u) || u.startsWith('file://')),
    );
    const forceMock = process.env.VIRAL_CREATE_FFMPEG_MOCK === 'true';
    const canFfmpeg = !forceMock && isFfmpegAvailable() && usableUrls.length > 0 && !ctx.clipMock;

    if (!canFfmpeg) {
      return {
        ...ctx,
        finalAssetId:
          ctx.clipAssetIds?.[0] ??
          ctx.storyboardImageAssetIds?.[0] ??
          ctx.productSheetAssetId ??
          `asset_final_mock_${ctx.seed}`,
        finalUrl: ctx.clipUrls?.[0] ?? ctx.storyboardImageUrls?.[0] ?? ctx.productSheetUrl,
        finalMock: true,
        concatNote: 'concat mock — missing real clips or ffmpeg',
      };
    }

    let workDir: string | undefined;
    try {
      const concat = await concatVideoUrls(usableUrls);
      workDir = concat.workDir;
      const stored = await ingestLocalFile(this.prisma, {
        userId: task.userId,
        taskId: task.id,
        featureCode: 'viral_create_final',
        filePath: concat.outputPath,
        mimeType: 'video/mp4',
      });
      return {
        ...ctx,
        finalAssetId: stored.assetId,
        finalUrl: stored.previewUrl,
        finalMock: false,
        concatNote: `ffmpeg concat x${concat.clipCount}`,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`[viral_create] concat failed: ${message}`);
      return {
        ...ctx,
        finalAssetId: ctx.clipAssetIds?.[0] ?? `asset_final_fallback_${ctx.seed}`,
        finalUrl: ctx.clipUrls?.[0],
        finalMock: true,
        concatNote: `concat failed: ${message.slice(0, 200)}`,
      };
    } finally {
      if (process.env.VIRAL_CREATE_KEEP_FFMPEG_WORKDIR !== 'true') {
        await cleanupWorkDir(workDir);
      }
    }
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

  private async createWork(task: GenerationTask, workType: string) {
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
        workType,
        title: `${workType} result`,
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
