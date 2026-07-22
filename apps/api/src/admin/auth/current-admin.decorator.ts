import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { AdminPrincipal } from './admin-auth.types';

export const CurrentAdmin = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AdminPrincipal => {
    const request = ctx.switchToHttp().getRequest<{ user: AdminPrincipal }>();
    return request.user;
  },
);
