import { Injectable, UnauthorizedException } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import type { UserPrincipal } from './auth.types';

@Injectable()
export class UserJwtAuthGuard extends AuthGuard('user-jwt') {
  handleRequest<TUser = UserPrincipal>(err: Error | null, user: TUser | false): TUser {
    if (err) {
      throw err;
    }
    if (!user) {
      throw new UnauthorizedException({
        code: 'AUTH_EXPIRED',
        message: '未登录',
      });
    }
    return user;
  }
}
