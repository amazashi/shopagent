import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import type { AdminPrincipal } from './admin-auth.types';

@Injectable()
export class AdminJwtAuthGuard extends AuthGuard('admin-jwt') {
  handleRequest<TUser = AdminPrincipal>(err: Error | null, user: TUser | false): TUser {
    if (err) {
      throw err;
    }
    if (!user) {
      throw new UnauthorizedException('Authentication required');
    }
    return user;
  }
}

@Injectable()
export class AdminRoleGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<{ user?: AdminPrincipal }>();
    const admin = request.user;

    if (!admin) {
      throw new ForbiddenException('Admin access required');
    }

    if (admin.role !== 'super_admin') {
      throw new ForbiddenException('Insufficient admin role');
    }

    return true;
  }
}
