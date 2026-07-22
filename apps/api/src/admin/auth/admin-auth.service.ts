import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../../audit/audit.service';
import { bigintToString } from '../../common/id.util';
import { AdminLoginDto } from './dto/admin-login.dto';
import type { AdminJwtPayload } from './admin-auth.types';

@Injectable()
export class AdminAuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly audit: AuditService,
  ) {}

  async login(dto: AdminLoginDto, ip?: string) {
    const admin = await this.prisma.adminUser.findUnique({
      where: { email: dto.email.toLowerCase() },
    });

    if (!admin || admin.status !== 'active') {
      throw new UnauthorizedException('Invalid email or password');
    }

    const ok = await bcrypt.compare(dto.password, admin.passwordHash);
    if (!ok) {
      await this.audit.write({
        adminUserId: admin.id,
        module: 'admin_auth',
        action: 'login_failed',
        reason: 'wrong_password',
        afterData: { email: admin.email },
        ip,
      });
      throw new UnauthorizedException('Invalid email or password');
    }

    await this.prisma.adminUser.update({
      where: { id: admin.id },
      data: { lastLoginAt: new Date() },
    });

    await this.audit.write({
      adminUserId: admin.id,
      module: 'admin_auth',
      action: 'login_success',
      targetType: 'admin_user',
      targetId: admin.id,
      afterData: { email: admin.email },
      ip,
    });

    const payload: AdminJwtPayload = {
      sub: bigintToString(admin.id),
      email: admin.email,
      role: admin.role,
      typ: 'admin',
    };

    const accessToken = await this.jwt.signAsync(payload);

    return {
      accessToken,
      admin: {
        id: bigintToString(admin.id),
        email: admin.email,
        displayName: admin.displayName,
        role: admin.role,
      },
    };
  }

  serializeAdmin(admin: {
    id: bigint;
    email: string;
    displayName: string | null;
    role: string;
  }) {
    return {
      id: bigintToString(admin.id),
      email: admin.email,
      displayName: admin.displayName,
      role: admin.role,
    };
  }

  assertAdminTokenPayload(payload: Record<string, unknown>) {
    if (payload.typ !== 'admin') {
      throw new ForbiddenException('Admin token required');
    }
  }
}
