import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../../database/prisma.service';
import type { AdminJwtPayload, AdminPrincipal } from './admin-auth.types';

@Injectable()
export class AdminJwtStrategy extends PassportStrategy(Strategy, 'admin-jwt') {
  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.get<string>('ADMIN_JWT_SECRET', 'dev-admin-jwt-secret'),
    });
  }

  async validate(payload: AdminJwtPayload): Promise<AdminPrincipal> {
    if (payload.typ !== 'admin') {
      throw new ForbiddenException('Admin token required');
    }

    if (payload.role !== 'super_admin') {
      throw new ForbiddenException('Insufficient admin role');
    }

    const admin = await this.prisma.adminUser.findUnique({
      where: { id: BigInt(payload.sub) },
    });

    if (!admin || admin.status !== 'active') {
      throw new UnauthorizedException('Admin account unavailable');
    }

    return {
      id: admin.id,
      email: admin.email,
      role: admin.role,
      displayName: admin.displayName,
    };
  }
}
