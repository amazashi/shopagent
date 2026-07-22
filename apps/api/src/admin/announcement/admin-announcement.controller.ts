import { Body, Controller, Get, HttpCode, Ip, Patch, UseGuards } from '@nestjs/common';
import { AdminJwtAuthGuard, AdminRoleGuard } from '../auth/admin-auth.guard';
import { CurrentAdmin } from '../auth/current-admin.decorator';
import type { AdminPrincipal } from '../auth/admin-auth.types';
import { AdminAnnouncementService } from './admin-announcement.service';
import { UpdateAnnouncementDto } from './dto/admin-announcement.dto';

@Controller('admin/announcement')
@UseGuards(AdminJwtAuthGuard, AdminRoleGuard)
export class AdminAnnouncementController {
  constructor(private readonly announcement: AdminAnnouncementService) {}

  @Get()
  get() {
    return this.announcement.get();
  }

  @Patch()
  @HttpCode(200)
  update(
    @CurrentAdmin() admin: AdminPrincipal,
    @Body() dto: UpdateAnnouncementDto,
    @Ip() ip: string,
  ) {
    return this.announcement.update(admin, dto, ip);
  }
}
