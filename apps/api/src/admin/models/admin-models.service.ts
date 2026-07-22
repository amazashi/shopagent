import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../../audit/audit.service';
import { BusinessException } from '../../common/business.exception';
import { nextSnowflakeId } from '../../common/id.util';
import type { AdminPrincipal } from '../auth/admin-auth.types';
import type {
  CreateModelDto,
  CreatePricingRuleDto,
  UpdateModelDto,
  UpdateFeaturePricingDto,
  UpdatePricingRuleDto,
} from './dto/admin-models.dto';

@Injectable()
export class AdminModelsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async listModels() {
    const models = await this.prisma.aiModel.findMany({ orderBy: { createdAt: 'desc' } });
    const modelIds = models.map((model) => model.id);
    const [capabilities, pricingRules] = await Promise.all([
      this.prisma.modelCapability.findMany({ where: { modelId: { in: modelIds } } }),
      this.prisma.modelPricingRule.findMany({ where: { modelId: { in: modelIds } } }),
    ]);

    return {
      items: models.map((model) => ({
        modelCode: model.modelCode,
        displayName: model.displayName,
        provider: model.provider,
        modelType: model.modelType,
        status: model.status,
        nsfwAllowed: model.nsfwAllowed,
        capabilityCount: capabilities.filter((item) => item.modelId === model.id).length,
        pricingRuleCount: pricingRules.filter((item) => item.modelId === model.id).length,
        createdAt: model.createdAt.toISOString(),
        updatedAt: model.updatedAt.toISOString(),
      })),
    };
  }

  async getModel(modelCode: string) {
    const model = await this.findModelOrThrow(modelCode);
    const [capabilities, pricingRules, mappings] = await Promise.all([
      this.prisma.modelCapability.findMany({ where: { modelId: model.id } }),
      this.prisma.modelPricingRule.findMany({
        where: { modelId: model.id },
        orderBy: { priority: 'asc' },
      }),
      this.prisma.featureModelMapping.findMany({
        where: { modelId: model.id, status: 'active', isSelectable: true },
        orderBy: [{ sortOrder: 'asc' }, { stageCode: 'asc' }],
      }),
    ]);
    const features = await this.prisma.aiFeature.findMany({
      where: { id: { in: mappings.map((mapping) => mapping.featureId) } },
    });
    const featureById = new Map(
      features.map((feature) => [feature.id.toString(), feature]),
    );
    const now = new Date();
    const activePricingRules = pricingRules.filter(
      (rule) =>
        rule.status === 'active' &&
        rule.effectiveFrom <= now &&
        (rule.effectiveTo == null || rule.effectiveTo >= now),
    );

    return {
      modelCode: model.modelCode,
      displayName: model.displayName,
      provider: model.provider,
      modelType: model.modelType,
      modelClass: model.modelClass,
      providerModelCode: model.providerModelCode,
      status: model.status,
      nsfwAllowed: model.nsfwAllowed,
      capabilities: capabilities.map((item) => ({
        id: item.id.toString(),
        capability: item.capability,
        maxReferenceImages: item.maxReferenceImages,
        maxReferenceVideos: item.maxReferenceVideos,
        durationMin: item.durationMin,
        durationMax: item.durationMax,
        supportedRatios: item.supportedRatios,
        supportedResolutions: item.supportedResolutions,
      })),
      pricingRules: pricingRules.map((item) => ({
        id: item.id.toString(),
        capability: item.capability,
        resolution: item.resolution,
        aspectRatio: item.aspectRatio,
        durationSeconds: item.durationSeconds,
        basePoints: Number(item.basePoints),
        priority: item.priority,
        status: item.status,
        effectiveFrom: item.effectiveFrom.toISOString(),
        effectiveTo: item.effectiveTo?.toISOString() ?? null,
      })),
      featurePricing: mappings.flatMap((mapping) => {
        const feature = featureById.get(mapping.featureId.toString());
        if (!feature) return [];
        const fallbackRule =
          activePricingRules.find((rule) => rule.capability === feature.featureCode) ??
          activePricingRules.find((rule) => rule.capability == null) ??
          activePricingRules[0];
        const fallbackPoints = Math.round(
          Number(fallbackRule?.basePoints ?? 20n) * Number(feature.pointMultiplier),
        );
        return [{
          featureCode: feature.featureCode,
          featureNameZh: feature.nameZh,
          featureNameEn: feature.nameEn,
          stageCode: mapping.stageCode,
          points: mapping.points == null ? fallbackPoints : Number(mapping.points),
          overridden: mapping.points != null,
        }];
      }),
    };
  }

  async createModel(admin: AdminPrincipal, dto: CreateModelDto, ip?: string) {
    const existing = await this.prisma.aiModel.findUnique({
      where: { modelCode: dto.modelCode },
    });
    if (existing) {
      throw new BusinessException('VALIDATION_ERROR', '模型编码已存在', 409);
    }

    const now = new Date();
    const model = await this.prisma.aiModel.create({
      data: {
        id: nextSnowflakeId(),
        modelCode: dto.modelCode,
        displayName: dto.displayName,
        provider: dto.provider,
        modelType: dto.modelType,
        providerModelCode: dto.providerModelCode,
        status: dto.status ?? 'active',
        nsfwAllowed: dto.nsfwAllowed ?? false,
        createdAt: now,
        updatedAt: now,
      },
    });

    await this.audit.write({
      adminUserId: admin.id,
      module: 'models',
      action: 'create',
      targetType: 'ai_model',
      targetId: model.id,
      afterData: { modelCode: model.modelCode, displayName: model.displayName },
      ip,
    });

    return { modelCode: model.modelCode, displayName: model.displayName, status: model.status };
  }

  async updateModel(
    admin: AdminPrincipal,
    modelCode: string,
    dto: UpdateModelDto,
    ip?: string,
  ) {
    const model = await this.findModelOrThrow(modelCode);
    const before = {
      displayName: model.displayName,
      status: model.status,
      nsfwAllowed: model.nsfwAllowed,
    };

    const updated = await this.prisma.aiModel.update({
      where: { id: model.id },
      data: {
        displayName: dto.displayName,
        status: dto.status,
        nsfwAllowed: dto.nsfwAllowed,
        updatedAt: new Date(),
      },
    });

    await this.audit.write({
      adminUserId: admin.id,
      module: 'models',
      action: 'update',
      targetType: 'ai_model',
      targetId: model.id,
      beforeData: before,
      afterData: {
        displayName: updated.displayName,
        status: updated.status,
        nsfwAllowed: updated.nsfwAllowed,
      },
      ip,
    });

    return {
      modelCode: updated.modelCode,
      displayName: updated.displayName,
      status: updated.status,
      nsfwAllowed: updated.nsfwAllowed,
    };
  }

  async createPricingRule(
    admin: AdminPrincipal,
    modelCode: string,
    dto: CreatePricingRuleDto,
    ip?: string,
  ) {
    const model = await this.findModelOrThrow(modelCode);
    const rule = await this.prisma.modelPricingRule.create({
      data: {
        id: nextSnowflakeId(),
        modelId: model.id,
        capability: dto.capability ?? null,
        resolution: dto.resolution ?? null,
        aspectRatio: dto.aspectRatio ?? null,
        durationSeconds: dto.durationSeconds ?? null,
        basePoints: BigInt(dto.basePoints),
        priority: dto.priority ?? 100,
        effectiveFrom: new Date(),
        status: 'active',
      },
    });

    await this.audit.write({
      adminUserId: admin.id,
      module: 'models',
      action: 'create_pricing_rule',
      targetType: 'model_pricing_rule',
      targetId: rule.id,
      afterData: {
        modelCode,
        basePoints: dto.basePoints,
        capability: dto.capability,
      },
      ip,
    });

    return {
      id: rule.id.toString(),
      modelCode,
      basePoints: dto.basePoints,
      status: rule.status,
    };
  }

  async updatePricingRule(
    admin: AdminPrincipal,
    ruleId: bigint,
    dto: UpdatePricingRuleDto,
    ip?: string,
  ) {
    const rule = await this.prisma.modelPricingRule.findUnique({ where: { id: ruleId } });
    if (!rule) {
      throw new BusinessException('VALIDATION_ERROR', '定价规则不存在', 404);
    }

    const before = {
      basePoints: Number(rule.basePoints),
      status: rule.status,
      priority: rule.priority,
    };

    const updated = await this.prisma.modelPricingRule.update({
      where: { id: ruleId },
      data: {
        basePoints: dto.basePoints != null ? BigInt(dto.basePoints) : undefined,
        status: dto.status,
        priority: dto.priority,
      },
    });

    await this.audit.write({
      adminUserId: admin.id,
      module: 'models',
      action: 'update_pricing_rule',
      targetType: 'model_pricing_rule',
      targetId: rule.id,
      beforeData: before,
      afterData: {
        basePoints: Number(updated.basePoints),
        status: updated.status,
        priority: updated.priority,
      },
      ip,
    });

    return {
      id: updated.id.toString(),
      basePoints: Number(updated.basePoints),
      status: updated.status,
      priority: updated.priority,
    };
  }

  async updateFeaturePricing(
    admin: AdminPrincipal,
    modelCode: string,
    featureCode: string,
    dto: UpdateFeaturePricingDto,
    ip?: string,
  ) {
    const [model, feature] = await Promise.all([
      this.findModelOrThrow(modelCode),
      this.prisma.aiFeature.findUnique({ where: { featureCode } }),
    ]);
    if (!feature) {
      throw new BusinessException('VALIDATION_ERROR', '功能不存在', 404);
    }
    const mappings = await this.prisma.featureModelMapping.findMany({
      where: {
        modelId: model.id,
        featureId: feature.id,
        status: 'active',
        isSelectable: true,
      },
    });
    if (mappings.length === 0) {
      throw new BusinessException('VALIDATION_ERROR', '该模型未映射到此功能', 404);
    }
    const beforePoints = mappings[0].points == null ? null : Number(mappings[0].points);
    await this.prisma.featureModelMapping.updateMany({
      where: { id: { in: mappings.map((mapping) => mapping.id) } },
      data: { points: BigInt(dto.points), updatedAt: new Date() },
    });

    await this.audit.write({
      adminUserId: admin.id,
      module: 'models',
      action: 'update_feature_pricing',
      targetType: 'feature_model_mapping',
      targetId: mappings[0].id,
      beforeData: { modelCode, featureCode, points: beforePoints },
      afterData: { modelCode, featureCode, points: dto.points },
      ip,
    });

    return { modelCode, featureCode, points: dto.points, overridden: true };
  }

  private async findModelOrThrow(modelCode: string) {
    const model = await this.prisma.aiModel.findUnique({ where: { modelCode } });
    if (!model) {
      throw new BusinessException('VALIDATION_ERROR', '模型不存在', 404);
    }
    return model;
  }
}
