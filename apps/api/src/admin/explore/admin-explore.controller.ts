import { Body, Controller, Delete, Get, HttpCode, Ip, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { AdminJwtAuthGuard, AdminRoleGuard } from '../auth/admin-auth.guard';
import { CurrentAdmin } from '../auth/current-admin.decorator';
import type { AdminPrincipal } from '../auth/admin-auth.types';
import { AdminExploreService } from './admin-explore.service';
import {
  AdminExploreQueryDto,
  CompleteExploreUploadDto,
  CreateExploreUploadDto,
  UpdateExploreSelectionDto,
} from './dto/admin-explore.dto';

@Controller('admin/explore')
@UseGuards(AdminJwtAuthGuard, AdminRoleGuard)
export class AdminExploreController {
  constructor(private readonly explore: AdminExploreService) {}

  @Get()
  list(@Query() query: AdminExploreQueryDto) {
    return this.explore.list(query);
  }

  @Post('upload-url')
  @HttpCode(200)
  createUploadUrl(
    @CurrentAdmin() admin: AdminPrincipal,
    @Body() dto: CreateExploreUploadDto,
  ) {
    return this.explore.createUploadUrl(admin, dto);
  }

  @Post('uploads/:uploadId/complete')
  @HttpCode(200)
  completeUpload(
    @CurrentAdmin() admin: AdminPrincipal,
    @Param('uploadId') uploadId: string,
    @Body() dto: CompleteExploreUploadDto,
    @Ip() ip: string,
  ) {
    return this.explore.completeUpload(admin, uploadId, dto, ip);
  }

  @Patch(':workId')
  @HttpCode(200)
  update(
    @CurrentAdmin() admin: AdminPrincipal,
    @Param('workId') workId: string,
    @Body() dto: UpdateExploreSelectionDto,
    @Ip() ip: string,
  ) {
    return this.explore.update(admin, workId, dto.selected, ip);
  }

  @Delete('uploads/:uploadId')
  @HttpCode(200)
  deleteUpload(
    @CurrentAdmin() admin: AdminPrincipal,
    @Param('uploadId') uploadId: string,
    @Ip() ip: string,
  ) {
    return this.explore.deleteUpload(admin, uploadId, ip);
  }
}
