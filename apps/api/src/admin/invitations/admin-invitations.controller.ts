import { Body, Controller, Get, HttpCode, Ip, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { AdminJwtAuthGuard, AdminRoleGuard } from '../auth/admin-auth.guard';
import { CurrentAdmin } from '../auth/current-admin.decorator';
import type { AdminPrincipal } from '../auth/admin-auth.types';
import { AdminInvitationsService } from './admin-invitations.service';
import {
  AdminInvitationsQueryDto,
  CreateInvitationDto,
  UpdateInvitationDto,
} from './dto/admin-invitations.dto';

@Controller('admin/invitation-codes')
@UseGuards(AdminJwtAuthGuard, AdminRoleGuard)
export class AdminInvitationsController {
  constructor(private readonly invitations: AdminInvitationsService) {}

  @Get()
  list(@Query() query: AdminInvitationsQueryDto) {
    return this.invitations.list(query);
  }

  @Post()
  @HttpCode(201)
  create(
    @CurrentAdmin() admin: AdminPrincipal,
    @Body() dto: CreateInvitationDto,
    @Ip() ip: string,
  ) {
    return this.invitations.create(admin, dto, ip);
  }

  @Patch(':id')
  @HttpCode(200)
  update(
    @CurrentAdmin() admin: AdminPrincipal,
    @Param('id') id: string,
    @Body() dto: UpdateInvitationDto,
    @Ip() ip: string,
  ) {
    return this.invitations.update(admin, id, dto, ip);
  }
}
