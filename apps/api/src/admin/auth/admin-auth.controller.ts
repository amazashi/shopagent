import {
  Body,
  Controller,
  Get,
  Ip,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AdminAuthService } from './admin-auth.service';
import { AdminLoginDto } from './dto/admin-login.dto';
import { AdminJwtAuthGuard, AdminRoleGuard } from './admin-auth.guard';
import { CurrentAdmin } from './current-admin.decorator';
import type { AdminPrincipal } from './admin-auth.types';

@Controller('admin')
export class AdminAuthController {
  constructor(private readonly adminAuth: AdminAuthService) {}

  @Post('auth/login')
  login(@Body() dto: AdminLoginDto, @Ip() ip: string) {
    return this.adminAuth.login(dto, ip);
  }

  @Get('me')
  @UseGuards(AdminJwtAuthGuard, AdminRoleGuard)
  me(@CurrentAdmin() admin: AdminPrincipal) {
    return this.adminAuth.serializeAdmin(admin);
  }

  @Get('ping')
  @UseGuards(AdminJwtAuthGuard, AdminRoleGuard)
  ping(@CurrentAdmin() admin: AdminPrincipal) {
    return { ok: true, adminId: admin.id.toString() };
  }
}
