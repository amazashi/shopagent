import { Body, Controller, Get, HttpCode, Ip, Param, Patch, Query, UseGuards } from '@nestjs/common';
import { AdminJwtAuthGuard, AdminRoleGuard } from '../auth/admin-auth.guard';
import { CurrentAdmin } from '../auth/current-admin.decorator';
import type { AdminPrincipal } from '../auth/admin-auth.types';
import { AdminUsersService } from './admin-users.service';
import { AdminUpdateUserDto, AdminUsersQueryDto } from './dto/admin-users.dto';

@Controller('admin/users')
@UseGuards(AdminJwtAuthGuard, AdminRoleGuard)
export class AdminUsersController {
  constructor(private readonly users: AdminUsersService) {}

  @Get()
  list(@Query() query: AdminUsersQueryDto) {
    return this.users.list(query);
  }

  @Get(':userId')
  getOne(@Param('userId') userId: string) {
    return this.users.getOne(userId);
  }

  @Patch(':userId')
  @HttpCode(200)
  update(
    @CurrentAdmin() admin: AdminPrincipal,
    @Param('userId') userId: string,
    @Body() dto: AdminUpdateUserDto,
    @Ip() ip: string,
  ) {
    return this.users.update(admin, userId, dto, ip);
  }
}
