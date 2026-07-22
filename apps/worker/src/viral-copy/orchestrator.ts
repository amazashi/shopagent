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
import { resolveImageSource, resolveVideoSourceForOmni } from './media-access';
import { analyzeVideoWithQwenOmni, isOmniConfigured } from './providers/qwen-omni';
import {
  planCharacterPromptsWithQwenB,
  rewriteScriptWithQwenA,
} from './providers/qwen-text';
import { generateViralCopyImage } from './providers/image-gen';
import { generateViralCopyVideo } from './providers/video-gen';
import {
  persistWorkflowCheckpoint,
  prepareWorkflowResume,
  throwIfWorkflowTestCheckpointFailure,
  throwIfWorkflowTestFailure,
} from '../workflow/resume';
import { runWithWorkflowProviderContext } from '../provider/workflow-execution';
import {
  createInitialViralCopyContext,
  VIRAL_COPY_STEPS,
  type ViralCopyContext,
  type ViralCopyStepCode,
} from './types';

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function asJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

/**
 * Viral copy multi-step orchestrator.
 * - omni_analyze: real Qwen3.5-Omni when DASHSCOPE_API_KEY is set
 * - character prompts (C) + product/character/storyboard images (E/F/G) when image keys set
 * - video clips via DashScope; concat via local FFmpeg when available
 * - source video: user upload only (web scrape deferred)
 */
export class ViralCopyOrchestrator {
  constructor(private readonly prisma: PrismaClient) {}

  async execute(task: GenerationTask, modelCode: string) {
    const input = (task.inputData ?? {}) as Record<string, unknown>;
    const resume = await prepareWorkflowResume({
      prisma: this.prisma,
      task,
      steps: VIRAL_COPY_STEPS,
      initialContext: createInitialViralCopyContext(input),
      modelCode,
    });
    let ctx = resume.context;

    if (!ctx.sourceVideoAssetId) {
      await this.fail(task.id, 'VALIDATION_ERROR', '请上传原视频（暂不支持网页抓取）');
      await releaseFrozenPoints(this.prisma, task.id);
      return;
    }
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
          Math.round((resume.startIndex / VIRAL_COPY_STEPS.length) * 90) + 5,
        ),
        startedAt: task.startedAt ?? new Date(),
        updatedAt: new Date(),
        outputData: asJson({
          context: ctx,
          stage: ctx.stage ?? 'validate_input',
          stageLabel:
            resume.startIndex > 0
              ? `从失败步骤续跑（已复用 ${resume.startIndex}/${VIRAL_COPY_STEPS.length}）`
              : '准备执行',
          stepsTotal: VIRAL_COPY_STEPS.length,
          stepsDone: resume.startIndex,
          resumedFromTaskId: resume.resumedFromTaskId,
          reusedStepCodes: resume.reusedStepCodes,
        }),
      },
    });

    try {
      for (let i = resume.startIndex; i < VIRAL_COPY_STEPS.length; i += 1) {
        if (await this.isCancelled(task.id)) {
          await releaseFrozenPoints(this.prisma, task.id);
          return;
        }

        const def = VIRAL_COPY_STEPS[i];
        const progress = Math.min(95, Math.round(((i + 1) / VIRAL_COPY_STEPS.length) * 90) + 5);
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
          await this.finishStep(stepId, {
            ok: true,
            summary: def.label,
            analysisPreview:
              def.stepCode === 'omni_analyze'
                ? String(ctx.analysis?.overallIntro ?? '').slice(0, 200)
                : def.stepCode === 'product_ref_image'
                  ? String(ctx.productSheetUrl ?? ctx.productSheetAssetId ?? '').slice(0, 200)
                  : undefined,
          });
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
              stepsTotal: VIRAL_COPY_STEPS.length,
              stepsDone: i + 1,
              omniModel: ctx.analysis?.model,
              resumedFromTaskId: resume.resumedFromTaskId,
              reusedStepCodes: resume.reusedStepCodes,
            }),
          },
        });

        if (def.stepCode !== 'omni_analyze') {
          await sleep(300);
        }
      }

      const previewUrl =
        ctx.clipUrls?.[0] ||
        ctx.finalUrl ||
        ctx.storyboardImageUrls?.[0] ||
        ctx.productSheetUrl ||
        ctx.characterSheetUrls?.[0] ||
        'https://images.unsplash.com/photo-1492144534655-ae79c964c9d7?w=800&h=1000&fit=crop';
      const omniReal = Boolean(ctx.analysis && !ctx.analysis.mock);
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
            : ctx.storyboardImageAssetIds?.length
              ? ctx.storyboardImageAssetIds
              : ctx.productSheetAssetId
                ? [ctx.productSheetAssetId]
                : [`asset_viral_copy_mock_${task.id.toString()}`],
        previewUrl,
        context: ctx,
        stage: 'succeeded',
        stageLabel:
          omniReal || scriptReal || anyImageReal || videoReal || concatReal
            ? `完成（Omni${omniReal ? '真' : '假'}/脚本${scriptReal ? '真' : '假'}/出图${anyImageReal ? '真' : '假'}/视频${videoReal ? '真' : '假'}/拼接${concatReal ? '真' : '假'}）`
            : '完成（骨架模拟）',
        mock: !(omniReal || scriptReal || anyImageReal || videoReal || concatReal),
        omniReal,
        scriptReal,
        productImageReal,
        characterImageReal,
        storyboardReal,
        videoReal,
        concatReal,
        resumedFromTaskId: resume.resumedFromTaskId,
        reusedStepCodes: resume.reusedStepCodes,
        note: 'Upload-only source. Omni + Qwen + image E/F/G + DashScope video + FFmpeg concat when available.',
      };

      await completeTaskWithConsumedPoints(this.prisma, task.id, {
        status: 'succeeded',
        progress: 100,
        outputData: asJson(outputData),
        finishedAt: new Date(),
        updatedAt: new Date(),
      });
      await this.createWork(task, 'viral_copy');
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await this.fail(task.id, 'VIRAL_COPY_ERROR', message);
      await releaseFrozenPoints(this.prisma, task.id);
    }
  }

  private async runStep(
    stepCode: ViralCopyStepCode,
    ctx: ViralCopyContext,
    modelCode: string,
    task: GenerationTask,
  ): Promise<ViralCopyContext> {
    switch (stepCode) {
      case 'validate_input':
        return {
          ...ctx,
          note: `validated upload video=${ctx.sourceVideoAssetId}; products=${ctx.productAssetIds.length}; characters=${ctx.characterAssetIds.length}`,
        };
      case 'omni_analyze':
        return this.runOmniAnalyze(ctx, task);
      case 'character_branch':
        return this.runCharacterBranch(ctx, modelCode, task);
      case 'product_ref_image':
        return this.runProductRefImage(ctx, modelCode, task);
      case 'script_rewrite':
        return this.runScriptRewrite(ctx, modelCode);
      case 'storyboard_loop':
        return this.runStoryboardLoop(ctx, modelCode, task);
      case 'concat_publish':
        return this.runConcatPublish(ctx, task);
      default:
        return ctx;
    }
  }

  private async runOmniAnalyze(
    ctx: ViralCopyContext,
    task: GenerationTask,
  ): Promise<ViralCopyContext> {
    if (!ctx.sourceVideoAssetId) {
      throw new Error('sourceVideoAssetId missing');
    }

    const forceMock = process.env.VIRAL_COPY_OMNI_MOCK === 'true';
    if (forceMock || !isOmniConfigured()) {
      console.warn(
        `[viral_copy] omni_analyze MOCK (configured=${isOmniConfigured()} forceMock=${forceMock})`,
      );
      return {
        ...ctx,
        analysis: {
          mock: true,
          overallIntro: 'Demo analysis (Omni key missing or VIRAL_COPY_OMNI_MOCK=true)',
          hasCharacters: ctx.characterAssetIds.length > 0,
          charactersDescription: ctx.characterAssetIds.length ? '用户上传角色参考' : '无',
          productDescription: ctx.userPrompt.slice(0, 200),
          storyboardScript: 'shot1 > shot2 > shot3 (mock)',
          rawText: '',
          model: 'mock',
        },
      };
    }

    const source = await resolveVideoSourceForOmni(
      this.prisma,
      task.userId,
      ctx.sourceVideoAssetId,
    );
    console.log(
      `[viral_copy] omni_analyze REAL kind=${source.kind} mime=${source.mimeType} asset=${ctx.sourceVideoAssetId}`,
    );

    const result = await analyzeVideoWithQwenOmni({
      videoUrl: source.value,
      sourceKind: source.kind,
      userHint: ctx.userPrompt,
    });

    return {
      ...ctx,
      analysis: {
        mock: false,
        overallIntro: result.overallIntro,
        hasCharacters: result.hasCharacters,
        charactersDescription: result.charactersDescription,
        productDescription: result.productDescription,
        storyboardScript: result.storyboardScript,
        rawText: result.rawText,
        model: result.model,
        usage: result.usage as Record<string, unknown>,
        sourceKind: result.sourceKind,
      },
    };
  }

  private async runCharacterBranch(
    ctx: ViralCopyContext,
    modelCode: string,
    task: GenerationTask,
  ): Promise<ViralCopyContext> {
    // User uploaded character references → generate standardized sheets via 附录 F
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
        } catch (error) {
          console.warn(
            `[viral_copy] character ref resolve failed ${refId}: ${
              error instanceof Error ? error.message : String(error)
            }`,
          );
        }

        const gen = await generateViralCopyImage({
          kind: 'character_sheet',
          detail: [
            `角色参考图索引：${idx + 1}/${ctx.characterAssetIds.length}`,
            `投放地区：${ctx.region}`,
            `产品信息：${ctx.userPrompt}`,
            '请严格参考输入的角色参考图生成标准化角色设定板。',
          ].join('\n'),
          videoModelCode: modelCode,
          nsfw: ctx.nsfw,
          reference: ref?.bytes ? { bytes: ref.bytes, mimeType: ref.mimeType } : null,
        });
        anyMock = anyMock || Boolean(gen.mock);
        const stored = await ingestOrKeepUrl(this.prisma, {
          userId: task.userId,
          taskId: task.id,
          featureCode: 'viral_copy_character_sheet',
          sourceUrl: gen.url,
        });
        sheetIds.push(stored.assetId);
        sheetUrls.push(stored.previewUrl);
      }

      console.log(
        `[viral_copy] character_branch from_upload count=${sheetIds.length} mock=${anyMock}`,
      );
      return {
        ...ctx,
        characterSheetAssetIds: sheetIds,
        characterSheetUrls: sheetUrls,
        characterSheetMock: anyMock,
        characterPlan: {
          count: sheetIds.length,
          prompts: [],
          mock: true,
        },
      };
    }

    const hasChars = Boolean(ctx.analysis?.hasCharacters);
    if (!hasChars) {
      return {
        ...ctx,
        characterSheetAssetIds: [],
        characterSheetUrls: [],
        characterSheetMock: false,
        characterPlan: { count: 0, prompts: [], mock: false },
      };
    }

    // No upload but original has characters → Qwen C prompts then image gen (F + D annex)
    const plan = await planCharacterPromptsWithQwenB({
      region: ctx.region,
      charactersDescription: ctx.analysis?.charactersDescription,
      userPrompt: ctx.userPrompt,
    });
    console.log(
      `[viral_copy] character_branch qwenC mock=${plan.mock} count=${plan.count} model=${plan.model}`,
    );

    if (plan.prompts.length === 0) {
      return {
        ...ctx,
        characterPlan: {
          count: 0,
          prompts: [],
          names: plan.names,
          model: plan.model,
          mock: plan.mock,
        },
        characterSheetAssetIds: [],
        characterSheetUrls: [],
        characterSheetMock: false,
      };
    }

    const sheetIds: string[] = [];
    const sheetUrls: string[] = [];
    let anyMock = false;
    for (let i = 0; i < plan.prompts.length; i += 1) {
      const gen = await generateViralCopyImage({
        kind: 'character_sheet',
        detail: plan.prompts[i],
        videoModelCode: modelCode,
        nsfw: ctx.nsfw,
        // text-to-image path (no upload ref)
        reference: null,
        extraNotes: `角色名称：${plan.names?.[i] ?? `角色${i + 1}`}\n投放地区：${ctx.region}`,
      });
      anyMock = anyMock || Boolean(gen.mock);
      const stored = await ingestOrKeepUrl(this.prisma, {
        userId: task.userId,
        taskId: task.id,
        featureCode: 'viral_copy_character_sheet',
        sourceUrl: gen.url,
      });
      sheetIds.push(stored.assetId);
      sheetUrls.push(stored.previewUrl);
    }

    return {
      ...ctx,
      characterPlan: {
        count: plan.count,
        prompts: plan.prompts,
        names: plan.names,
        model: plan.model,
        mock: plan.mock,
      },
      characterSheetAssetIds: sheetIds,
      characterSheetUrls: sheetUrls,
      characterSheetMock: anyMock,
    };
  }

  private async runProductRefImage(
    ctx: ViralCopyContext,
    modelCode: string,
    task: GenerationTask,
  ): Promise<ViralCopyContext> {
    const productId = ctx.productAssetIds[0];
    if (!productId) {
      throw new Error('productAssetIds empty');
    }

    let ref: { bytes?: Buffer; mimeType: string } | null = null;
    try {
      const resolved = await resolveImageSource(this.prisma, task.userId, productId);
      ref = { bytes: resolved.bytes, mimeType: resolved.mimeType };
    } catch (error) {
      console.warn(
        `[viral_copy] product ref resolve failed ${productId}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }

    const gen = await generateViralCopyImage({
      kind: 'product_sheet',
      detail: [
        `产品卖点/信息：${ctx.userPrompt}`,
        `投放地区：${ctx.region}`,
        `原产品描写：${ctx.analysis?.productDescription ?? ''}`,
        '请严格参考输入的产品参考图生成标准化产品设定板。',
      ].join('\n'),
      videoModelCode: modelCode,
      nsfw: ctx.nsfw,
      reference: ref?.bytes ? { bytes: ref.bytes, mimeType: ref.mimeType } : null,
    });

    const stored = await ingestOrKeepUrl(this.prisma, {
      userId: task.userId,
      taskId: task.id,
      featureCode: 'viral_copy_product_sheet',
      sourceUrl: gen.url,
    });

    console.log(
      `[viral_copy] product_ref_image mock=${Boolean(gen.mock)} channel=${gen.channel} asset=${stored.assetId}`,
    );

    return {
      ...ctx,
      productSheetAssetId: stored.assetId,
      productSheetUrl: stored.previewUrl,
      productSheetMock: Boolean(gen.mock),
      imagePipelineNote: gen.mock
        ? 'product sheet mock (no image API key or VIRAL_COPY_IMAGE_MOCK)'
        : `product sheet via ${gen.channel}/${gen.model}${gen.usedEdits ? ' (edits)' : ''}`,
    };
  }

  private async runScriptRewrite(
    ctx: ViralCopyContext,
    modelCode: string,
  ): Promise<ViralCopyContext> {
    const result = await rewriteScriptWithQwenA({
      userPrompt: ctx.userPrompt,
      region: ctx.region,
      language: ctx.language,
      videoModelCode: modelCode,
      analysis: {
        overallIntro: ctx.analysis?.overallIntro,
        productDescription: ctx.analysis?.productDescription,
        storyboardScript: ctx.analysis?.storyboardScript,
        charactersDescription: ctx.analysis?.charactersDescription,
      },
      productSheetNote: ctx.productSheetUrl
        ? `已生成产品设定图：${ctx.productSheetUrl}`
        : '已提供产品参考图，请按设定图约束产品外观',
      characterSheetNote:
        (ctx.characterSheetUrls?.length ?? 0) > 0
          ? `已生成角色设定图 ${ctx.characterSheetUrls!.length} 张`
          : ctx.analysis?.charactersDescription ?? '如无则保持与原片一致或无角色',
    });
    console.log(
      `[viral_copy] script_rewrite mock=${result.mock} groups=${result.groups.length} model=${result.model}`,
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
    ctx: ViralCopyContext,
    modelCode: string,
    task: GenerationTask,
  ): Promise<ViralCopyContext> {
    const groups = ctx.script?.groups ?? [];
    const n = Math.max(1, groups.length || 1);
    // Cap expensive video generations in one task (override via env)
    const maxGroups = Math.min(
      n,
      Math.max(1, Number(process.env.VIRAL_COPY_MAX_VIDEO_GROUPS ?? 3)),
    );

    // Resolve product/character sheet bytes once for G edits preference
    let productRef: { bytes: Buffer; mimeType: string } | null = null;
    if (ctx.productAssetIds[0]) {
      try {
        const resolved = await resolveImageSource(
          this.prisma,
          task.userId,
          ctx.productAssetIds[0],
        );
        if (resolved.bytes) {
          productRef = { bytes: resolved.bytes, mimeType: resolved.mimeType };
        }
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

    for (let i = restoredStoryboardCount; i < n; i += 1) {
      const group = groups[i];
      const detail = [
        `### 视频整体介绍\n${ctx.script?.globalIntro ?? ctx.analysis?.overallIntro ?? ''}`,
        `### 第${i + 1}组\n${group?.script ?? group?.tableMarkdown ?? '分镜组内容缺失'}`,
        `产品设定图：${ctx.productSheetUrl ?? '见产品参考图'}`,
        `角色设定图：${(ctx.characterSheetUrls ?? []).join(', ') || '无'}`,
        `投放语言：${ctx.language}`,
      ].join('\n\n');

      const gen = await generateViralCopyImage({
        kind: 'storyboard',
        detail,
        videoModelCode: modelCode,
        nsfw: ctx.nsfw,
        reference: productRef,
        size: '1024x1024',
      });
      storyboardMock = storyboardMock || Boolean(gen.mock);
      const stored = await ingestOrKeepUrl(this.prisma, {
        userId: task.userId,
        taskId: task.id,
        featureCode: 'viral_copy_storyboard',
        sourceUrl: gen.url,
      });
      storyboardIds.push(stored.assetId);
      storyboardUrls.push(stored.previewUrl);
      const checkpointContext: ViralCopyContext = {
        ...ctx,
        storyboardImageAssetIds: storyboardIds,
        storyboardImageUrls: storyboardUrls,
        storyboardImageMock: storyboardMock,
      };
      await persistWorkflowCheckpoint({
        prisma: this.prisma,
        taskId: task.id,
        context: checkpointContext,
        progress: 5 + ((5 + storyboardIds.length / (n + maxGroups)) / VIRAL_COPY_STEPS.length) * 90,
        stageLabel: `分镜图 ${storyboardIds.length}/${n}`,
        stepsDone: 5,
        stepsTotal: VIRAL_COPY_STEPS.length,
        details: {
          storyboardImagesDone: storyboardIds.length,
          storyboardImagesTotal: n,
          videoGroupsDone: ctx.clipAssetIds?.length ?? 0,
          videoGroupsTotal: maxGroups,
        },
      });
      throwIfWorkflowTestCheckpointFailure('storyboard_image', storyboardIds.length);
    }

    // Video clips — DashScope t2v / r2v / i2v when keyed
    // Group continuity: after each real clip, extract last frame → next group i2v first_frame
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
        throw new Error('task cancelled during storyboard_loop video');
      }
      const group = groups[i];
      const storyboardUrl = storyboardUrls[i];
      const useBridge = Boolean(prevLastFrameUrl && bridgeEnabled && i > 0);
      const videoPrompt = [
        ctx.script?.globalIntro?.slice(0, 800) ?? '',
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

      try {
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
          featureCode: 'viral_copy_clip',
          sourceUrl: video.url,
        });
        clipAssetIds.push(stored.assetId);
        clipUrls.push(stored.previewUrl);

        // Prepare bridge frame for the next group (skip mock / non-fetchable urls)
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
              featureCode: 'viral_copy_bridge_frame',
              filePath: frame.jpegPath,
              mimeType: 'image/jpeg',
            });
            if (/^https?:\/\//i.test(bridge.previewUrl) || bridge.previewUrl.startsWith('file://')) {
              // DashScope needs http(s); file:// only works in pure local mock chains
              if (/^https?:\/\//i.test(bridge.previewUrl)) {
                prevLastFrameUrl = bridge.previewUrl;
              }
              bridgeFrameAssetIds.push(bridge.assetId);
              bridgeFrameUrls.push(bridge.previewUrl);
              bridgeCount += 1;
              console.log(
                `[viral_copy] bridge frame after group ${i + 1} → ${bridge.previewUrl.slice(0, 120)}`,
              );
            }
          } catch (frameErr) {
            const msg = frameErr instanceof Error ? frameErr.message : String(frameErr);
            console.warn(
              `[viral_copy] bridge frame extract failed after group ${i + 1}: ${msg} (next group falls back to storyboard refs)`,
            );
          } finally {
            if (process.env.VIRAL_COPY_KEEP_FFMPEG_WORKDIR !== 'true') {
              await cleanupWorkDir(frameWorkDir);
            }
          }
        }

        const checkpointContext: ViralCopyContext = {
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
          progress: 5 + ((5 + (n + clipAssetIds.length) / (n + maxGroups)) / VIRAL_COPY_STEPS.length) * 90,
          stageLabel: `分组视频 ${clipAssetIds.length}/${maxGroups}`,
          stepsDone: 5,
          stepsTotal: VIRAL_COPY_STEPS.length,
          details: {
            storyboardImagesDone: storyboardIds.length,
            storyboardImagesTotal: n,
            videoGroupsDone: clipAssetIds.length,
            videoGroupsTotal: maxGroups,
          },
        });
        throwIfWorkflowTestCheckpointFailure('storyboard_video', clipAssetIds.length);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.error(`[viral_copy] video group ${i + 1}/${maxGroups} failed: ${message}`);
        // Fail the whole step — billing/consistency: partial clips without fail is confusing
        throw new Error(`分镜视频第${i + 1}组生成失败: ${message}`);
      }
    }

    console.log(
      `[viral_copy] storyboard_loop groups=${n} videoGroups=${maxGroups} storyboardMock=${storyboardMock} clipMock=${clipMock} bridgeFrames=${bridgeCount}`,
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
      imagePipelineNote: [
        ctx.imagePipelineNote,
        storyboardMock ? 'storyboard mock' : `storyboard x${n} real`,
      ]
        .filter(Boolean)
        .join(' | '),
      videoPipelineNote: clipMock
        ? 'video clips mock (no DASHSCOPE key or VIRAL_COPY_VIDEO_MOCK)'
        : `video clips x${maxGroups} real (DashScope)${bridgeCount > 0 ? `; i2v bridge x${bridgeCount}` : ''}`,
    };
  }

  private async runConcatPublish(
    ctx: ViralCopyContext,
    task: GenerationTask,
  ): Promise<ViralCopyContext> {
    const clipUrls = (ctx.clipUrls ?? []).filter(
      (u) => typeof u === 'string' && u.length > 0 && !u.includes('unsplash.com'),
    );
    // Mock clips often point at unsplash images — skip ffmpeg for those
    const usableUrls =
      clipUrls.length > 0
        ? clipUrls
        : (ctx.clipUrls ?? []).filter((u) => /^https?:\/\//i.test(u) || u.startsWith('file://'));

    const forceMock = process.env.VIRAL_COPY_FFMPEG_MOCK === 'true';
    const canFfmpeg = !forceMock && isFfmpegAvailable() && usableUrls.length > 0 && !ctx.clipMock;

    if (!canFfmpeg) {
      const fallbackUrl =
        ctx.clipUrls?.[0] ?? ctx.storyboardImageUrls?.[0] ?? ctx.productSheetUrl;
      const fallbackId =
        ctx.clipAssetIds?.[0] ??
        ctx.storyboardImageAssetIds?.[0] ??
        ctx.productSheetAssetId ??
        `asset_final_mock_${ctx.seed}`;
      console.warn(
        `[viral_copy] concat_publish MOCK (ffmpeg=${isFfmpegAvailable()} clips=${usableUrls.length} clipMock=${ctx.clipMock} forceMock=${forceMock})`,
      );
      return {
        ...ctx,
        finalAssetId: fallbackId,
        finalUrl: fallbackUrl,
        finalMock: true,
        concatNote: 'concat mock — missing real clips or ffmpeg',
      };
    }

    let workDir: string | undefined;
    try {
      const concat = await concatVideoUrls(usableUrls);
      workDir = concat.workDir;
      console.log(
        `[viral_copy] concat ok clips=${concat.clipCount} out=${concat.outputPath} ffmpeg=${concat.ffmpeg}`,
      );

      const stored = await ingestLocalFile(this.prisma, {
        userId: task.userId,
        taskId: task.id,
        featureCode: 'viral_copy_final',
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
      console.error(`[viral_copy] concat_publish failed: ${message}`);
      // Soft-fail: publish first clip rather than failing whole multi-step task
      return {
        ...ctx,
        finalAssetId: ctx.clipAssetIds?.[0] ?? `asset_final_fallback_${ctx.seed}`,
        finalUrl: ctx.clipUrls?.[0],
        finalMock: true,
        concatNote: `concat failed, fallback first clip: ${message.slice(0, 200)}`,
      };
    } finally {
      if (process.env.VIRAL_COPY_KEEP_FFMPEG_WORKDIR !== 'true') {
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

  private async finishStep(
    stepId: bigint,
    result: { ok: boolean; summary: string; analysisPreview?: string },
  ) {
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
