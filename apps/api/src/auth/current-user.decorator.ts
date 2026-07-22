import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { UserPrincipal } from './auth.types';

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): UserPrincipal => {
    const request = ctx.switchToHttp().getRequest<{ user: UserPrincipal }>();
    return request.user;
  },
);
