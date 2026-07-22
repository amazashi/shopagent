import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Prisma } from '@shopagent/database';
import { PrismaService } from '../database/prisma.service';
import { BusinessException } from '../common/business.exception';
import { nextSnowflakeId } from '../common/id.util';
import { OutboxService } from '../outbox/outbox.service';
import { CreditsLedgerService } from '../credits/credits-ledger.service';
import type { UserPrincipal } from '../auth/auth.types';
import type { CreateTaskDto, CreateTaskQuoteDto } from './dto/tasks.dto';
import {
  parseTaskPublicId,
  toGenerationTask,
} from './tasks.mapper';
import type { QuoteResponse } from './tasks.types';
import { createRequestId } from '../common/request-id.util';
import { RateLimitService } from '../rate-limit/rate-limit.service';
import { parseAssetPublicId } from '../assets/asset-rules';

const LISTING_IMAGE_TYPES = new Set([
  'Main Image',
  'Usage Scenarios',
  'Detail Shots',
  'Size Chart',
  'Craftsmanship Details',
  'Ingredients',
  'Recommendations',
  'Key Selling Points',
  'Multi-angle Views',
  'Brand Story',
  'Specifications',
  'Before & After',
  'After-sales Service',
  'Product Series',
]);

@Injectable()
export class TasksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly creditsLedger: CreditsLedgerService,
    private readonly rateLimit: RateLimitService,
  ) {}

  async createQuote(user: UserPrincipal, dto: CreateTaskQuoteDto): Promise<QuoteResponse> {
    await this.rateLimit.consumeTaskOperation({
      operation: 'quote',
      userId: user.id,
      featureCode: dto.featureCode,
    });
    const feature = await this.prisma.aiFeature.findUnique({
      where: { featureCode: dto.featureCode },
    });
    if (!feature || feature.status !== 'active') {
      throw new BusinessException('VALIDATION_ERROR', '功能不存在或已禁用');
    }

    const model = await this.prisma.aiModel.findUnique({
      where: { modelCode: dto.modelCode },
    });
    if (!model || model.status !== 'active') {
      throw new BusinessException('MODEL_UNAVAILABLE', '当前模型不可用', 503);
    }
    await this.ensureModelSupportsFeature(feature.id, dto.featureCode, model.id);
    if (dto.input && Object.keys(dto.input).length > 0) {
      await this.validateFeatureInput(user, dto.featureCode, dto.input, model.id);
    } else if (dto.featureCode === 'image_set') {
      throw new BusinessException('VALIDATION_ERROR', '商品套图必须选择图片类别');
    }

    const now = new Date();
    const [featureModelMapping, pricingRules] = await Promise.all([
      this.prisma.featureModelMapping.findFirst({
        where: {
          featureId: feature.id,
          modelId: model.id,
          status: 'active',
          isSelectable: true,
        },
        orderBy: [{ isDefault: 'desc' }, { sortOrder: 'asc' }],
      }),
      this.prisma.modelPricingRule.findMany({
        where: {
          modelId: model.id,
          status: 'active',
          effectiveFrom: { lte: now },
          OR: [{ effectiveTo: null }, { effectiveTo: { gte: now } }],
        },
        orderBy: { priority: 'asc' },
      }),
    ]);
    const pricing =
      pricingRules.find((rule) => rule.capability === dto.featureCode) ??
      pricingRules.find((rule) => rule.capability == null) ??
      pricingRules[0];
    const basePoints = pricing ? Number(pricing.basePoints) : 20;
    const featureMultiplier = Number(feature.pointMultiplier);
    const unitPoints =
      featureModelMapping?.points == null
        ? Math.round(basePoints * featureMultiplier)
        : Number(featureModelMapping.points);
    const outputCount = this.getOutputCount(dto.featureCode, dto.input ?? {});
    const credits = unitPoints * outputCount;

    const quoteNo = `quote_${nextSnowflakeId()}`;
    const inputSnapshot = {
      featureCode: dto.featureCode,
      modelCode: dto.modelCode,
      input: dto.input ?? {},
    };

    await this.prisma.quote.create({
      data: {
        id: nextSnowflakeId(),
        quoteNo,
        userId: user.id,
        featureId: feature.id,
        modelId: model.id,
        featureCode: dto.featureCode,
        modelCode: dto.modelCode,
        inputHash: createHash('sha256').update(JSON.stringify(inputSnapshot)).digest('hex'),
        inputSnapshot: inputSnapshot as Prisma.InputJsonValue,
        pricingSnapshot: {
          basePoints,
          featureMultiplier,
          unitPoints,
          outputCount,
          featureModelOverride: featureModelMapping?.points != null,
        },
        estimatedPoints: BigInt(credits),
        breakdown: {
          model: dto.modelCode,
          featureMultiplier: outputCount,
          outputCount,
          unitPoints,
        },
        status: 'active',
        expiresAt: new Date(now.getTime() + 10 * 60_000),
        createdAt: now,
      },
    });

    return {
      quoteId: quoteNo,
      credits,
      breakdown: {
        model: dto.modelCode,
        featureMultiplier: outputCount,
        outputCount,
        unitPoints,
      },
      expiresAt: new Date(now.getTime() + 10 * 60_000).toISOString(),
    };
  }

  async createTask(
    user: UserPrincipal,
    dto: CreateTaskDto,
    traceId?: string,
    idempotencyKey?: string,
  ) {
    const reservationKey = idempotencyKey?.trim() || `task:create:${dto.quoteId}`;

    const existingReservation = await this.prisma.creditReservation.findUnique({
      where: {
        userId_idempotencyKey: { userId: user.id, idempotencyKey: reservationKey },
      },
    });
    if (existingReservation) {
      const existingTask = await this.prisma.generationTask.findUnique({
        where: { id: existingReservation.taskId },
      });
      if (existingTask && existingTask.userId === user.id) {
        const featureCode =
          (existingTask.featureSnapshot as { featureCode?: string } | null)?.featureCode ??
          dto.featureCode;
        return toGenerationTask(existingTask, featureCode);
      }
    }

    await this.rateLimit.consumeTaskOperation({
      operation: 'create',
      userId: user.id,
      featureCode: dto.featureCode,
    });

    const quote = await this.prisma.quote.findFirst({
      where: { quoteNo: dto.quoteId, userId: user.id },
    });
    if (!quote) {
      throw new BusinessException('VALIDATION_ERROR', '报价不存在');
    }
    if (quote.featureCode !== dto.featureCode || quote.modelCode !== dto.modelCode) {
      throw new BusinessException('VALIDATION_ERROR', '报价与功能或模型不匹配');
    }
    if (quote.status !== 'active') {
      throw new BusinessException('VALIDATION_ERROR', '报价已失效，请重新获取');
    }
    if (quote.expiresAt.getTime() < Date.now()) {
      throw new BusinessException('VALIDATION_ERROR', '报价已过期，请重新获取');
    }

    const feature = await this.prisma.aiFeature.findUnique({
      where: { featureCode: dto.featureCode },
    });
    if (!feature || feature.status !== 'active') {
      throw new BusinessException('VALIDATION_ERROR', '功能不存在或已禁用');
    }

    const model = await this.prisma.aiModel.findUnique({
      where: { modelCode: dto.modelCode },
    });
    if (!model || model.status !== 'active') {
      throw new BusinessException('MODEL_UNAVAILABLE', '当前模型不可用', 503);
    }
    await this.ensureModelSupportsFeature(feature.id, dto.featureCode, model.id);
    await this.validateFeatureInput(user, dto.featureCode, dto.input, model.id);
    const outputCount = this.getOutputCount(dto.featureCode, dto.input);
    const quoteBreakdown =
      quote.breakdown && typeof quote.breakdown === 'object' && !Array.isArray(quote.breakdown)
        ? (quote.breakdown as Record<string, unknown>)
        : {};
    if (Number(quoteBreakdown.outputCount ?? 1) !== outputCount) {
      throw new BusinessException(
        'VALIDATION_ERROR',
        '生成数量已变化，请重新获取报价',
      );
    }
    const trainingAssetId = this.parseTrainingAssetId(dto.featureCode, dto.input);

    const now = new Date();
    const taskId = nextSnowflakeId();
    const taskNo = `T${taskId.toString()}`;
    const credits = Number(quote.estimatedPoints);

    const outboxPayload = this.outbox.buildTaskCreatedEnvelope({
      taskId,
      userId: user.id,
      featureCode: dto.featureCode,
      traceId: traceId ?? createRequestId(),
    });

    const task = await this.prisma.$transaction(async (tx) => {
      const created = await tx.generationTask.create({
        data: {
          id: taskId,
          taskNo,
          userId: user.id,
          featureId: feature.id,
          selectedModelId: model.id,
          status: 'queued',
          settlementStatus: 'none',
          inputData: dto.input as Prisma.InputJsonValue,
          pricingSnapshot: quote.pricingSnapshot ?? {},
          featureSnapshot: { featureCode: dto.featureCode, modelCode: dto.modelCode },
          estimatedPoints: quote.estimatedPoints,
          frozenPoints: BigInt(credits),
          consumedPoints: 0n,
          progress: 0,
          createdAt: now,
          updatedAt: now,
        },
      });

      if (trainingAssetId) {
        const name = String(dto.input.name ?? '').trim().slice(0, 100);
        const claimed = await tx.mediaAsset.updateMany({
          where: {
            id: trainingAssetId,
            userId: user.id,
            status: 'ready',
            deletedAt: null,
          },
          data: {
            displayName: name || undefined,
            provider: 'hifly',
            providerResourceId: null,
            status: 'generating',
          },
        });
        if (claimed.count !== 1) {
          throw new BusinessException(
            'VALIDATION_ERROR',
            '训练素材状态已变化，请重新选择素材',
          );
        }
      }

      await this.creditsLedger.freezeForTask(tx, {
        userId: user.id,
        taskId,
        quoteId: quote.id,
        points: quote.estimatedPoints,
        idempotencyKey: reservationKey,
      });

      await tx.generationTask.update({
        where: { id: taskId },
        data: { settlementStatus: 'frozen', updatedAt: now },
      });

      await tx.quote.update({
        where: { id: quote.id },
        data: { status: 'used', usedByTaskId: taskId },
      });

      await tx.outboxEvent.create({ data: outboxPayload.record });

      return created;
    });

    return toGenerationTask(task, dto.featureCode);
  }

  private async ensureModelSupportsFeature(
    featureId: bigint,
    featureCode: string,
    modelId: bigint,
  ) {
    const mapping = await this.prisma.featureModelMapping.findFirst({
      where: { featureId, modelId, status: 'active' },
      select: { id: true },
    });
    if (mapping) return;

    const capabilities = await this.prisma.modelCapability.findMany({
      where: { modelId },
      select: { capability: true },
    });
    const modes = capabilities.map((item) => item.capability);
    const exact = modes.includes(featureCode);
    const imageWorkflow =
      ['image_set', 'try_on'].includes(featureCode) &&
      modes.some((mode) => mode.includes('image'));
    const videoWorkflow =
      ['viral_copy', 'viral_create'].includes(featureCode) &&
      modes.some((mode) =>
        ['text_to_video', 'image_to_video', 'reference_video'].includes(mode),
      );
    if (exact || imageWorkflow || videoWorkflow) return;

    throw new BusinessException(
      'MODEL_UNAVAILABLE',
      '当前模型不支持所选功能',
      503,
    );
  }

  private async validateFeatureInput(
    user: UserPrincipal,
    featureCode: string,
    input: Record<string, unknown>,
    modelId: bigint,
  ) {
    const requiredText = (value: unknown, field: string) => {
      if (typeof value !== 'string' || !value.trim()) {
        throw new BusinessException('VALIDATION_ERROR', `${field} 不能为空`);
      }
      return value.trim();
    };
    const requireHiflyResource = async (
      value: unknown,
      field: string,
      expectedKind: 'avatar' | 'voice',
    ) => {
      const resource = requiredText(value, field);
      if (resource.startsWith('asset_')) {
        const assetId = parseAssetPublicId(resource);
        const asset = assetId
          ? await this.prisma.mediaAsset.findFirst({
              where: {
                id: assetId,
                userId: user.id,
                provider: 'hifly',
                providerResourceId: { not: null },
                status: 'ready',
                deletedAt: null,
              },
              select: { objectKey: true },
            })
          : null;
        const purpose = asset?.objectKey.split('/')[0];
        const matchesKind =
          expectedKind === 'avatar' ? purpose === 'avatar' : purpose === 'audio';
        if (!asset || !matchesKind) {
          throw new BusinessException(
            'VALIDATION_ERROR',
            `${field} 必须选择已训练完成的飞影${expectedKind === 'avatar' ? '形象' : '声音'}`,
          );
        }
      }
      return resource;
    };

    if (featureCode === 'try_on') {
      const readIds = (primary: unknown, fallback?: unknown) => {
        const source = Array.isArray(primary)
          ? primary
          : Array.isArray(fallback)
            ? fallback
            : typeof primary === 'string'
              ? [primary]
              : [];
        return source
          .filter((value): value is string => typeof value === 'string')
          .map((value) => value.trim())
          .filter(Boolean)
          .filter((value, index, all) => all.indexOf(value) === index);
      };
      const modelIds = readIds(input.modelAssetIds, input.characterAssetIds);
      const clothingIds = readIds(input.clothingAssetIds, input.productAssetIds);
      const accessoryIds = readIds(input.accessoryAssetIds);
      const backgroundIds = readIds(
        input.backgroundAssetIds,
        input.backgroundAssetId ? [input.backgroundAssetId] : undefined,
      );
      if (modelIds.length !== 1) {
        throw new BusinessException('VALIDATION_ERROR', '模特图必须且只能上传 1 张');
      }
      if (clothingIds.length < 1) {
        throw new BusinessException('VALIDATION_ERROR', '服装图必须至少上传 1 张');
      }
      if (accessoryIds.length < 1) {
        throw new BusinessException('VALIDATION_ERROR', '配饰图必须至少上传 1 张');
      }
      if (clothingIds.length + accessoryIds.length > 8) {
        throw new BusinessException(
          'VALIDATION_ERROR',
          '服装图和配饰图合计最多上传 8 张',
        );
      }
      if (backgroundIds.length > 1) {
        throw new BusinessException('VALIDATION_ERROR', '背景图最多上传 1 张');
      }
      if (
        backgroundIds.length > 0 &&
        typeof input.backgroundEnv === 'string' &&
        input.backgroundEnv.trim()
      ) {
        throw new BusinessException(
          'VALIDATION_ERROR',
          '上传背景图后不能再选择背景环境',
        );
      }
      const requirements = requiredText(
        input.requirements ?? input.prompt,
        '试衣要求',
      );
      if (requirements.length > 2_000) {
        throw new BusinessException('VALIDATION_ERROR', '试衣要求不能超过 2000 字');
      }
      const aspectRatio = String(input.aspectRatio ?? '3:4');
      if (!['16:9', '4:3', '1:1', '3:4', '9:16'].includes(aspectRatio)) {
        throw new BusinessException('VALIDATION_ERROR', '试衣图片比例不受支持');
      }

      const capabilities = await this.prisma.modelCapability.findMany({
        where: { modelId },
        select: { maxReferenceImages: true },
      });
      const providerReferenceLimit = capabilities.reduce(
        (max, capability) => Math.max(max, capability.maxReferenceImages),
        0,
      );
      const allIds = [...modelIds, ...clothingIds, ...accessoryIds, ...backgroundIds];
      if (providerReferenceLimit > 0 && allIds.length > providerReferenceLimit) {
        throw new BusinessException(
          'VALIDATION_ERROR',
          `当前模型合计最多支持 ${providerReferenceLimit} 张参考图片`,
        );
      }
      const parsedIds = allIds.map(parseAssetPublicId);
      if (parsedIds.some((assetId) => assetId == null)) {
        throw new BusinessException('VALIDATION_ERROR', '试衣图片素材 ID 格式无效');
      }
      const validImages = await this.prisma.mediaAsset.count({
        where: {
          id: { in: parsedIds as bigint[] },
          userId: user.id,
          status: 'ready',
          mimeType: { startsWith: 'image/' },
          deletedAt: null,
        },
      });
      if (validImages !== allIds.length) {
        throw new BusinessException(
          'VALIDATION_ERROR',
          '试衣素材必须是当前用户已上传完成的图片',
        );
      }
      return;
    }

    if (featureCode === 'image_set') {
      const imageTypes = this.parseListingImageTypes(input);
      const uniqueTypes = new Set(imageTypes);
      if (
        imageTypes.length < 1 ||
        imageTypes.length > LISTING_IMAGE_TYPES.size ||
        uniqueTypes.size !== imageTypes.length ||
        imageTypes.some((imageType) => !LISTING_IMAGE_TYPES.has(imageType))
      ) {
        throw new BusinessException(
          'VALIDATION_ERROR',
          '图片类别必须从 Listing 支持的 14 个类别中选择，且不能重复',
        );
      }
      return;
    }

    if (featureCode === 'reference_video') {
      const readAssetIds = (arrayValue: unknown, singleValue?: unknown) => {
        const values = Array.isArray(arrayValue)
          ? arrayValue
          : typeof singleValue === 'string'
            ? [singleValue]
            : [];
        return values
          .filter(
            (value): value is string =>
              typeof value === 'string' && value.trim().length > 0,
          )
          .map((value) => value.trim());
      };
      const imageIds = readAssetIds(input.referenceImageAssetIds);
      const videoIds = readAssetIds(
        input.referenceVideoAssetIds,
        input.referenceVideoAssetId,
      );
      const audioIds = readAssetIds(
        input.referenceAudioAssetIds,
        input.referenceAudioAssetId,
      );
      if (imageIds.length + videoIds.length + audioIds.length === 0) {
        throw new BusinessException(
          'VALIDATION_ERROR',
          '参考生视频至少需要上传一个当前模型支持的参考素材',
        );
      }

      const capability = await this.prisma.modelCapability.findFirst({
        where: { modelId, capability: 'reference_video' },
        select: {
          maxReferenceImages: true,
          maxReferenceVideos: true,
          maxReferenceAudios: true,
          config: true,
        },
      });
      if (!capability) {
        throw new BusinessException(
          'MODEL_UNAVAILABLE',
          '当前模型不支持参考生视频',
          503,
        );
      }

      const assertWithinLimit = (count: number, max: number, label: string) => {
        if (count > max) {
          throw new BusinessException(
            'VALIDATION_ERROR',
            max === 0
              ? `当前模型不支持上传参考${label}`
              : `当前模型最多支持 ${max} 个参考${label}`,
          );
        }
      };
      assertWithinLimit(imageIds.length, capability.maxReferenceImages, '图片');
      assertWithinLimit(videoIds.length, capability.maxReferenceVideos, '视频');
      assertWithinLimit(audioIds.length, capability.maxReferenceAudios, '音频');

      const config =
        capability.config &&
        typeof capability.config === 'object' &&
        !Array.isArray(capability.config)
          ? (capability.config as Record<string, unknown>)
          : {};
      const maxReferenceMediaTotal = Number(config.maxReferenceMediaTotal ?? 0);
      if (config.requiresVisualReference === true && imageIds.length + videoIds.length === 0) {
        throw new BusinessException(
          'VALIDATION_ERROR',
          '当前模型使用参考音频时还需要至少一个参考图片或参考视频',
        );
      }
      if (
        Number.isFinite(maxReferenceMediaTotal) &&
        maxReferenceMediaTotal > 0 &&
        imageIds.length + videoIds.length > maxReferenceMediaTotal
      ) {
        throw new BusinessException(
          'VALIDATION_ERROR',
          `当前模型的参考图片和参考视频合计最多支持 ${maxReferenceMediaTotal} 个`,
        );
      }

      const assertOwnedAssets = async (
        ids: string[],
        mimePrefix: 'image/' | 'video/' | 'audio/',
        label: string,
      ) => {
        if (ids.length === 0) return;
        const parsedIds = ids.map(parseAssetPublicId);
        if (parsedIds.some((assetId) => assetId == null)) {
          throw new BusinessException(
            'VALIDATION_ERROR',
            `参考${label}素材 ID 格式无效`,
          );
        }
        const validAssets = await this.prisma.mediaAsset.count({
          where: {
            id: { in: parsedIds as bigint[] },
            userId: user.id,
            status: 'ready',
            mimeType: { startsWith: mimePrefix },
            deletedAt: null,
          },
        });
        if (validAssets !== ids.length) {
          throw new BusinessException(
            'VALIDATION_ERROR',
            `参考${label}必须是当前用户已上传完成的${label}素材`,
          );
        }
      };
      await assertOwnedAssets(imageIds, 'image/', '图片');
      await assertOwnedAssets(videoIds, 'video/', '视频');
      await assertOwnedAssets(audioIds, 'audio/', '音频');
      return;
    }

    if (featureCode === 'image_to_video') {
      const frameAssetIds = Array.isArray(input.frameAssetIds)
        ? input.frameAssetIds.filter(
            (value): value is string => typeof value === 'string' && value.trim().length > 0,
          ).map((value) => value.trim())
        : [];
      if (frameAssetIds.length < 1 || frameAssetIds.length > 2) {
        throw new BusinessException(
          'VALIDATION_ERROR',
          '图生视频必须上传首帧，且最多上传首帧和尾帧两张图片',
        );
      }
      const parsedFrameAssetIds = frameAssetIds.map(parseAssetPublicId);
      if (parsedFrameAssetIds.some((assetId) => assetId == null)) {
        throw new BusinessException('VALIDATION_ERROR', '首帧或尾帧图片 ID 格式无效');
      }
      const validFrameAssets = await this.prisma.mediaAsset.count({
        where: {
          id: { in: parsedFrameAssetIds as bigint[] },
          userId: user.id,
          status: 'ready',
          mimeType: { startsWith: 'image/' },
          deletedAt: null,
        },
      });
      if (validFrameAssets !== frameAssetIds.length) {
        throw new BusinessException(
          'VALIDATION_ERROR',
          '首帧和尾帧必须是当前用户已上传完成的图片',
        );
      }
      if (frameAssetIds.length === 2) {
        const supportsFirstLastFrame = await this.prisma.modelCapability.findFirst({
          where: { modelId, supportsFirstLastFrame: true },
          select: { id: true },
        });
        if (!supportsFirstLastFrame) {
          throw new BusinessException(
            'VALIDATION_ERROR',
            '当前模型不支持首尾帧，只能上传一张首帧图片',
          );
        }
      }
      return;
    }

    if (featureCode === 'reference_image') {
      const imageAssetIds = Array.isArray(input.imageAssetIds)
        ? input.imageAssetIds
            .filter(
              (value): value is string =>
                typeof value === 'string' && value.trim().length > 0,
            )
            .map((value) => value.trim())
            .filter((value, index, all) => all.indexOf(value) === index)
        : [];
      const capability = await this.prisma.modelCapability.findFirst({
        where: { modelId, capability: 'reference_image' },
        select: { maxReferenceImages: true },
      });
      if (!capability) {
        throw new BusinessException(
          'MODEL_UNAVAILABLE',
          '当前模型不支持图片融合',
          503,
        );
      }
      if (
        imageAssetIds.length < 1 ||
        imageAssetIds.length > capability.maxReferenceImages
      ) {
        throw new BusinessException(
          'VALIDATION_ERROR',
          `当前模型需要 1-${capability.maxReferenceImages} 张参考图片`,
        );
      }
      const parsedImageAssetIds = imageAssetIds.map(parseAssetPublicId);
      if (parsedImageAssetIds.some((assetId) => assetId == null)) {
        throw new BusinessException('VALIDATION_ERROR', '参考图片素材 ID 格式无效');
      }
      const validImages = await this.prisma.mediaAsset.count({
        where: {
          id: { in: parsedImageAssetIds as bigint[] },
          userId: user.id,
          status: 'ready',
          mimeType: { startsWith: 'image/' },
          deletedAt: null,
        },
      });
      if (validImages !== imageAssetIds.length) {
        throw new BusinessException(
          'VALIDATION_ERROR',
          '参考图必须是当前用户已上传完成的图片素材',
        );
      }
      return;
    }

    if (featureCode === 'image_edit') {
      const imageAssetIds = [
        ...(typeof input.imageAssetId === 'string' ? [input.imageAssetId] : []),
        ...(Array.isArray(input.imageAssetIds)
          ? input.imageAssetIds.filter(
              (value): value is string => typeof value === 'string',
            )
          : []),
      ]
        .map((value) => value.trim())
        .filter(Boolean)
        .filter((value, index, all) => all.indexOf(value) === index);
      if (imageAssetIds.length !== 1) {
        throw new BusinessException(
          'VALIDATION_ERROR',
          '图片编辑必须且只能上传一张原图',
        );
      }
      const imageAssetId = parseAssetPublicId(imageAssetIds[0]);
      if (!imageAssetId) {
        throw new BusinessException('VALIDATION_ERROR', '原图素材 ID 格式无效');
      }
      const validImage = await this.prisma.mediaAsset.findFirst({
        where: {
          id: imageAssetId,
          userId: user.id,
          status: 'ready',
          mimeType: { startsWith: 'image/' },
          deletedAt: null,
        },
        select: { id: true },
      });
      if (!validImage) {
        throw new BusinessException(
          'VALIDATION_ERROR',
          '原图必须是当前用户已上传完成的图片素材',
        );
      }
      return;
    }

    if (featureCode === 'avatar_create' || featureCode === 'voice_clone') {
      const name = requiredText(input.name, 'name');
      if (name.length > 20) {
        throw new BusinessException('VALIDATION_ERROR', 'name 不能超过 20 个字');
      }
      const assetPublicId = this.trainingAssetPublicId(featureCode, input);
      const assetId = parseAssetPublicId(assetPublicId);
      if (!assetId) {
        throw new BusinessException('VALIDATION_ERROR', '训练素材 ID 格式无效');
      }
      const asset = await this.prisma.mediaAsset.findFirst({
        where: {
          id: assetId,
          userId: user.id,
          status: 'ready',
          deletedAt: null,
        },
        select: { mimeType: true, objectKey: true },
      });
      const mime = asset?.mimeType ?? '';
      const valid =
        featureCode === 'avatar_create'
          ? mime.startsWith('image/') || mime.startsWith('video/')
          : mime.startsWith('audio/');
      if (!asset || !valid) {
        throw new BusinessException(
          'VALIDATION_ERROR',
          featureCode === 'avatar_create'
            ? '自定义形象需要已上传完成的图片或视频素材'
            : '声音克隆需要已上传完成的音频素材',
        );
      }
      if (
        featureCode === 'avatar_create' &&
        asset.objectKey.split('/')[0] !== 'avatar'
      ) {
        throw new BusinessException('VALIDATION_ERROR', '形象训练素材用途不正确');
      }
      return;
    }

    if (featureCode !== 'digital_human') return;

    await requireHiflyResource(input.avatarId ?? input.avatar, 'avatarId', 'avatar');
    const hasScript = typeof input.script === 'string' && input.script.trim().length > 0;
    const hasAudio =
      typeof input.audioAssetId === 'string' && input.audioAssetId.trim().length > 0;
    const requestedMode = typeof input.mode === 'string' ? input.mode : undefined;
    if (requestedMode && !['text', 'audio'].includes(requestedMode)) {
      throw new BusinessException('VALIDATION_ERROR', 'mode 仅支持 text 或 audio');
    }
    if (hasScript === hasAudio) {
      throw new BusinessException(
        'VALIDATION_ERROR',
        '数字人任务必须且只能选择文字驱动或语音驱动中的一种',
      );
    }

    if (hasScript) {
      const script = requiredText(input.script, 'script');
      if (script.length > 10_000) {
        throw new BusinessException('VALIDATION_ERROR', 'script 不能超过 10000 字');
      }
      await requireHiflyResource(input.voiceId ?? input.voice, 'voiceId', 'voice');
      return;
    }

    const assetPublicId = requiredText(input.audioAssetId, 'audioAssetId');
    const assetId = parseAssetPublicId(assetPublicId);
    if (!assetId) {
      throw new BusinessException('VALIDATION_ERROR', 'audioAssetId 格式无效');
    }
    const asset = await this.prisma.mediaAsset.findFirst({
      where: {
        id: assetId,
        userId: user.id,
        status: 'ready',
        deletedAt: null,
      },
      select: { mimeType: true },
    });
    if (!asset || !asset.mimeType?.startsWith('audio/')) {
      throw new BusinessException(
        'VALIDATION_ERROR',
        '语音驱动需要属于当前用户且已上传完成的音频素材',
      );
    }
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
    const asset = candidates.find(
      (value) => typeof value === 'string' && value.trim().startsWith('asset_'),
    );
    if (typeof asset !== 'string') {
      throw new BusinessException('VALIDATION_ERROR', '缺少训练素材');
    }
    return asset.trim();
  }

  private parseListingImageTypes(input: Record<string, unknown>): string[] {
    return Array.isArray(input.imageTypes)
      ? input.imageTypes
          .filter((value): value is string => typeof value === 'string')
          .map((value) => value.trim())
          .filter(Boolean)
      : [];
  }

  private getOutputCount(featureCode: string, input: Record<string, unknown>): number {
    if (featureCode === 'image_set') {
      return this.parseListingImageTypes(input).length;
    }
    if (['text_to_image', 'image_edit', 'reference_image'].includes(featureCode)) {
      const quantity = Number(input.quantity ?? 1);
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 3) {
        throw new BusinessException('VALIDATION_ERROR', '图片生成数量必须为 1-3');
      }
      return quantity;
    }
    return 1;
  }

  private parseTrainingAssetId(
    featureCode: string,
    input: Record<string, unknown>,
  ): bigint | null {
    if (!['avatar_create', 'voice_clone'].includes(featureCode)) return null;
    return parseAssetPublicId(this.trainingAssetPublicId(featureCode, input));
  }

  async getTask(user: UserPrincipal, taskPublicId: string) {
    const task = await this.requireOwnedTask(user, taskPublicId);
    const featureCode =
      (task.featureSnapshot as { featureCode?: string } | null)?.featureCode ?? 'text_to_image';
    return toGenerationTask(task, featureCode);
  }

  async listTaskSteps(user: UserPrincipal, taskPublicId: string) {
    const task = await this.requireOwnedTask(user, taskPublicId);
    const steps = await this.prisma.taskStep.findMany({
      where: { taskId: task.id },
      orderBy: { stepNo: 'asc' },
    });

    return {
      items: steps.map((step) => {
        const input = step.inputData as { reused?: boolean } | null;
        const output = step.outputData as { summary?: string } | null;
        return {
          id: `step_${step.id.toString()}`,
          stepNo: step.stepNo,
          stepCode: step.stepCode,
          status: step.status,
          reused: Boolean(input?.reused),
          retryCount: step.retryCount,
          maxRetries: step.maxRetries,
          summary: output?.summary,
          errorCode: step.errorCode ?? undefined,
          errorMessage: step.errorMessage ?? undefined,
          startedAt: step.startedAt?.toISOString(),
          finishedAt: step.finishedAt?.toISOString(),
        };
      }),
      total: steps.length,
    };
  }

  async listTasks(user: UserPrincipal, page = 1, pageSize = 20) {
    const skip = (page - 1) * pageSize;
    const where = { userId: user.id };

    const [rows, total] = await Promise.all([
      this.prisma.generationTask.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: pageSize,
      }),
      this.prisma.generationTask.count({ where }),
    ]);

    return {
      items: rows.map((task) => {
        const featureCode =
          (task.featureSnapshot as { featureCode?: string } | null)?.featureCode ??
          'text_to_image';
        return toGenerationTask(task, featureCode);
      }),
      total,
    };
  }

  async cancelTask(user: UserPrincipal, taskPublicId: string) {
    const task = await this.requireOwnedTask(user, taskPublicId);
    const featureCode =
      (task.featureSnapshot as { featureCode?: string } | null)?.featureCode ?? 'text_to_image';

    if (['succeeded', 'failed', 'cancelled'].includes(task.status)) {
      return toGenerationTask(task, featureCode);
    }

    const now = new Date();
    await this.prisma.generationTask.update({
      where: { id: task.id },
      data: {
        status: 'cancelled',
        progress: 0,
        finishedAt: now,
        updatedAt: now,
      },
    });

    const cancelledTrainingAssetId = this.parseTrainingAssetId(
      featureCode,
      (task.inputData ?? {}) as Record<string, unknown>,
    );
    if (cancelledTrainingAssetId) {
      await this.prisma.mediaAsset.updateMany({
        where: { id: cancelledTrainingAssetId, userId: user.id, status: 'generating' },
        data: { status: 'failed' },
      });
    }

    await this.creditsLedger.releaseFrozenPoints(task.id);

    const updated = await this.prisma.generationTask.findUniqueOrThrow({
      where: { id: task.id },
    });
    return toGenerationTask(updated, featureCode);
  }

  async retryTask(user: UserPrincipal, taskPublicId: string, traceId?: string) {
    const oldTask = await this.requireOwnedTask(user, taskPublicId);
    const featureCode =
      (oldTask.featureSnapshot as { featureCode?: string } | null)?.featureCode ??
      'text_to_image';
    const modelCode =
      (oldTask.featureSnapshot as { modelCode?: string } | null)?.modelCode ?? '';

    if (!['failed', 'cancelled'].includes(oldTask.status)) {
      throw new BusinessException('TASK_NOT_RETRYABLE', '当前任务状态不可重试', 400);
    }

    const reservationKey = `task:retry:${oldTask.id.toString()}`;
    const existingReservation = await this.prisma.creditReservation.findUnique({
      where: {
        userId_idempotencyKey: { userId: user.id, idempotencyKey: reservationKey },
      },
    });
    if (existingReservation) {
      const existingTask = await this.prisma.generationTask.findUnique({
        where: { id: existingReservation.taskId },
      });
      if (existingTask) {
        return toGenerationTask(existingTask, featureCode);
      }
    }

    await this.rateLimit.consumeTaskOperation({
      operation: 'retry',
      userId: user.id,
      featureCode,
    });

    const model = oldTask.selectedModelId
      ? await this.prisma.aiModel.findUnique({ where: { id: oldTask.selectedModelId } })
      : null;
    if (!model || model.status !== 'active') {
      throw new BusinessException('MODEL_UNAVAILABLE', '当前模型不可用', 503);
    }

    const now = new Date();
    const quoteId = nextSnowflakeId();
    const quoteNo = `quote_${quoteId.toString()}`;
    const taskId = nextSnowflakeId();
    const taskNo = `T${taskId.toString()}`;
    const credits = oldTask.estimatedPoints;

    const outboxPayload = this.outbox.buildTaskCreatedEnvelope({
      taskId,
      userId: user.id,
      featureCode,
      traceId: traceId ?? createRequestId(),
    });

    const task = await this.prisma.$transaction(async (tx) => {
      await tx.quote.create({
        data: {
          id: quoteId,
          quoteNo,
          userId: user.id,
          featureId: oldTask.featureId,
          modelId: model.id,
          featureCode,
          modelCode: modelCode || model.modelCode,
          inputHash: createHash('sha256')
            .update(JSON.stringify(oldTask.inputData ?? {}))
            .digest('hex'),
          inputSnapshot: {
            featureCode,
            modelCode: modelCode || model.modelCode,
            input: oldTask.inputData ?? {},
          } as Prisma.InputJsonValue,
          pricingSnapshot: oldTask.pricingSnapshot ?? {},
          estimatedPoints: credits,
          breakdown: { model: model.modelCode, retryOf: oldTask.id.toString() },
          status: 'used',
          usedByTaskId: taskId,
          expiresAt: new Date(now.getTime() + 10 * 60_000),
          createdAt: now,
        },
      });

      const created = await tx.generationTask.create({
        data: {
          id: taskId,
          taskNo,
          userId: user.id,
          featureId: oldTask.featureId,
          selectedModelId: model.id,
          parentTaskId: oldTask.id,
          status: 'queued',
          settlementStatus: 'none',
          inputData: oldTask.inputData as Prisma.InputJsonValue,
          pricingSnapshot: oldTask.pricingSnapshot ?? {},
          featureSnapshot: { featureCode, modelCode: modelCode || model.modelCode },
          estimatedPoints: credits,
          frozenPoints: credits,
          consumedPoints: 0n,
          progress: 0,
          createdAt: now,
          updatedAt: now,
        },
      });

      const trainingAssetId = this.parseTrainingAssetId(
        featureCode,
        (oldTask.inputData ?? {}) as Record<string, unknown>,
      );
      if (trainingAssetId) {
        const claimed = await tx.mediaAsset.updateMany({
          where: {
            id: trainingAssetId,
            userId: user.id,
            status: { in: ['failed', 'ready'] },
            deletedAt: null,
          },
          data: {
            status: 'generating',
            provider: 'hifly',
            providerResourceId: null,
          },
        });
        if (claimed.count !== 1) {
          throw new BusinessException('VALIDATION_ERROR', '训练素材当前不可重试');
        }
      }

      await this.creditsLedger.freezeForTask(tx, {
        userId: user.id,
        taskId,
        quoteId,
        points: credits,
        idempotencyKey: reservationKey,
      });

      await tx.generationTask.update({
        where: { id: taskId },
        data: { settlementStatus: 'frozen', updatedAt: now },
      });

      await tx.outboxEvent.create({ data: outboxPayload.record });

      return created;
    });

    return toGenerationTask(task, featureCode);
  }

  private async requireOwnedTask(user: UserPrincipal, taskPublicId: string) {
    const taskId = parseTaskPublicId(taskPublicId);
    if (!taskId) {
      throw new BusinessException('TASK_NOT_FOUND', '任务不存在', 404);
    }

    const task = await this.prisma.generationTask.findFirst({
      where: { id: taskId, userId: user.id },
    });
    if (!task) {
      throw new BusinessException('TASK_NOT_FOUND', '任务不存在', 404);
    }
    return task;
  }
}
