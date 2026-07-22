import { Body, Controller, Headers, HttpCode, Ip, Post, UseGuards } from '@nestjs/common';
import { AdminJwtAuthGuard, AdminRoleGuard } from '../auth/admin-auth.guard';
import { CurrentAdmin } from '../auth/current-admin.decorator';
import type { AdminPrincipal } from '../auth/admin-auth.types';
import { AdminPointsService } from './admin-points.service';
import { AdminPointsAdjustDto } from './dto/admin-points.dto';

@Controller('admin/points')
@UseGuards(AdminJwtAuthGuard, AdminRoleGuard)
export class AdminPointsController {
  constructor(private readonly points: AdminPointsService) {}

  @Post('grant')
  @HttpCode(200)
  grant(
    @CurrentAdmin() admin: AdminPrincipal,
    @Body() dto: AdminPointsAdjustDto,
    @Ip() ip: string,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.points.grant(
      admin,
      { ...dto, idempotencyKey: dto.idempotencyKey ?? idempotencyKey },
      ip,
    );
  }

  @Post('deduct')
  @HttpCode(200)
  deduct(
    @CurrentAdmin() admin: AdminPrincipal,
    @Body() dto: AdminPointsAdjustDto,
    @Ip() ip: string,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.points.deduct(
      admin,
      { ...dto, idempotencyKey: dto.idempotencyKey ?? idempotencyKey },
      ip,
    );
  }
}
