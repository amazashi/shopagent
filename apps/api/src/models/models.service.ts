import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { BusinessException } from '../common/business.exception';
import {
  matchesFeatureCode,
  toModelCapabilityDto,
  type ModelCapabilityDto,
} from './models.mapper';

@Injectable()
export class ModelsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * List models for a featureCode.
   * Prefer feature_model_mappings when present; fall back to capability heuristic.
   */
  async listByFeature(featureCode: string): Promise<ModelCapabilityDto[]> {
    const mapped = await this.listByFeatureMapping(featureCode);
    if (mapped.length > 0) {
      return mapped;
    }
    return this.listByCapabilityHeuristic(featureCode);
  }

  private async listByFeatureMapping(featureCode: string): Promise<ModelCapabilityDto[]> {
    const feature = await this.prisma.aiFeature.findUnique({
      where: { featureCode },
    });
    if (!feature) return [];

    const mappings = await this.prisma.featureModelMapping.findMany({
      where: { featureId: feature.id, status: 'active' },
      orderBy: [{ isDefault: 'desc' }, { sortOrder: 'asc' }],
    });
    if (mappings.length === 0) return [];

    const modelIds = mappings.map((m) => m.modelId);
    const models = await this.prisma.aiModel.findMany({
      where: { id: { in: modelIds } },
    });
    const modelMap = new Map(models.map((m) => [m.id.toString(), m]));
    const ordered = mappings
      .map((m) => modelMap.get(m.modelId.toString()))
      .filter((m): m is NonNullable<typeof m> => !!m);

    const pointsByModelId = new Map(
      mappings
        .filter((mapping) => mapping.points != null)
        .map((mapping) => [mapping.modelId.toString(), Number(mapping.points)]),
    );
    return this.attachCapabilities(
      ordered,
      featureCode,
      Number(feature.pointMultiplier),
      pointsByModelId,
    );
  }

  private async listByCapabilityHeuristic(
    featureCode: string,
  ): Promise<ModelCapabilityDto[]> {
    const models = await this.prisma.aiModel.findMany({
      where: { status: { in: ['active', 'inactive'] } },
      orderBy: { displayName: 'asc' },
    });
    if (models.length === 0) return [];

    const feature = await this.prisma.aiFeature.findUnique({
      where: { featureCode },
      select: { pointMultiplier: true },
    });
    const withCaps = await this.attachCapabilities(
      models,
      featureCode,
      Number(feature?.pointMultiplier ?? 1),
    );
    return withCaps.filter((item) => matchesFeatureCode(featureCode, item.allowedModes));
  }

  private async attachCapabilities(
    models: Array<{
      id: bigint;
      modelCode: string;
      displayName: string;
      provider: string;
      status: string;
      nsfwAllowed: boolean;
    }>,
    featureCode?: string,
    featureMultiplier = 1,
    pointsByModelId = new Map<string, number>(),
  ): Promise<ModelCapabilityDto[]> {
    if (models.length === 0) return [];
    const modelIds = models.map((m) => m.id);
    const now = new Date();
    const [capabilities, pricingRules] = await Promise.all([
      this.prisma.modelCapability.findMany({ where: { modelId: { in: modelIds } } }),
      this.prisma.modelPricingRule.findMany({
        where: { modelId: { in: modelIds }, status: 'active' },
      }),
    ]);
    const activePricingRules = pricingRules.filter(
      (rule) =>
        rule.effectiveFrom <= now && (rule.effectiveTo == null || rule.effectiveTo >= now),
    );

    return models.map((model) => {
      const modelCaps = capabilities.filter((item) => item.modelId === model.id);
      const modelPricing = activePricingRules.filter((item) => item.modelId === model.id);
      const dto = toModelCapabilityDto(model, modelCaps, modelPricing);
      if (!featureCode) return dto;
      const pricing =
        modelPricing.find((rule) => rule.capability === featureCode) ??
        modelPricing.find((rule) => rule.capability == null) ??
        modelPricing[0];
      const configuredPoints = pointsByModelId.get(model.id.toString());
      return {
        ...dto,
        estimatedCredits:
          configuredPoints ??
          Math.round(Number(pricing?.basePoints ?? 20n) * featureMultiplier),
      };
    });
  }

  async getCapability(modelId: string): Promise<ModelCapabilityDto> {
    const model = await this.prisma.aiModel.findUnique({ where: { modelCode: modelId } });
    if (!model) {
      throw new BusinessException('MODEL_UNAVAILABLE', '模型不存在', 404);
    }
    if (model.status !== 'active') {
      throw new BusinessException('MODEL_UNAVAILABLE', '该模型已禁用', 403);
    }

    const [dto] = await this.attachCapabilities([model]);
    return dto;
  }
}
