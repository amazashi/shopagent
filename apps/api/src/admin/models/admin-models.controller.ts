import {
  Body,
  Controller,
  Get,
  HttpCode,
  Ip,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AdminJwtAuthGuard, AdminRoleGuard } from '../auth/admin-auth.guard';
import { CurrentAdmin } from '../auth/current-admin.decorator';
import type { AdminPrincipal } from '../auth/admin-auth.types';
import { AdminModelsService } from './admin-models.service';
import {
  CreateModelDto,
  CreatePricingRuleDto,
  UpdateModelDto,
  UpdateFeaturePricingDto,
  UpdatePricingRuleDto,
} from './dto/admin-models.dto';

@Controller('admin/models')
@UseGuards(AdminJwtAuthGuard, AdminRoleGuard)
export class AdminModelsController {
  constructor(private readonly adminModels: AdminModelsService) {}

  @Get()
  list() {
    return this.adminModels.listModels();
  }

  @Get(':modelCode')
  getOne(@Param('modelCode') modelCode: string) {
    return this.adminModels.getModel(modelCode);
  }

  @Post()
  @HttpCode(201)
  create(
    @CurrentAdmin() admin: AdminPrincipal,
    @Body() dto: CreateModelDto,
    @Ip() ip: string,
  ) {
    return this.adminModels.createModel(admin, dto, ip);
  }

  @Patch('pricing-rules/:ruleId')
  @HttpCode(200)
  updatePricingRule(
    @CurrentAdmin() admin: AdminPrincipal,
    @Param('ruleId') ruleId: string,
    @Body() dto: UpdatePricingRuleDto,
    @Ip() ip: string,
  ) {
    return this.adminModels.updatePricingRule(admin, BigInt(ruleId), dto, ip);
  }

  @Post(':modelCode/pricing-rules')
  @HttpCode(201)
  createPricingRule(
    @CurrentAdmin() admin: AdminPrincipal,
    @Param('modelCode') modelCode: string,
    @Body() dto: CreatePricingRuleDto,
    @Ip() ip: string,
  ) {
    return this.adminModels.createPricingRule(admin, modelCode, dto, ip);
  }

  @Patch(':modelCode/feature-pricing/:featureCode')
  @HttpCode(200)
  updateFeaturePricing(
    @CurrentAdmin() admin: AdminPrincipal,
    @Param('modelCode') modelCode: string,
    @Param('featureCode') featureCode: string,
    @Body() dto: UpdateFeaturePricingDto,
    @Ip() ip: string,
  ) {
    return this.adminModels.updateFeaturePricing(
      admin,
      modelCode,
      featureCode,
      dto,
      ip,
    );
  }

  @Patch(':modelCode')
  @HttpCode(200)
  update(
    @CurrentAdmin() admin: AdminPrincipal,
    @Param('modelCode') modelCode: string,
    @Body() dto: UpdateModelDto,
    @Ip() ip: string,
  ) {
    return this.adminModels.updateModel(admin, modelCode, dto, ip);
  }
}
