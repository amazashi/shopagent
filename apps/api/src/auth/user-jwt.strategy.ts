import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../database/prisma.service';
import type { UserJwtPayload, UserPrincipal } from './auth.types';

@Injectable()
export class UserJwtStrategy extends PassportStrategy(Strategy, 'user-jwt') {
  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.get<string>('USER_JWT_SECRET', 'dev-user-jwt-secret'),
    });
  }

  async validate(payload: UserJwtPayload): Promise<UserPrincipal> {
    if (payload.typ !== 'user') {
      throw new ForbiddenException({
        code: 'AUTH_FORBIDDEN',
        message: 'User token required',
      });
    }

    const user = await this.prisma.user.findUnique({
      where: { id: BigInt(payload.sub) },
    });

    if (!user || user.status !== 'active') {
      throw new UnauthorizedException({
        code: 'AUTH_EXPIRED',
        message: '登录已过期',
      });
    }

    return {
      id: user.id,
      publicId: user.publicId,
      email: user.email,
      nickname: user.nickname,
      avatarUrl: user.avatarUrl,
      shareProgramEnabled: user.shareProgramEnabled,
    };
  }
}
