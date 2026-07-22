import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import type { Request } from 'express';
import { Observable, map } from 'rxjs';
import { createRequestId } from './request-id.util';

@Injectable()
export class ApiResponseInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<Request>();
    const path = request.path;

    if (
      path === '/health' ||
      path === '/health/ready' ||
      path.startsWith('/admin')
    ) {
      return next.handle();
    }

    const requestId = createRequestId(request.header('x-request-id'));

    return next.handle().pipe(
      map((data) => ({
        code: 'OK',
        message: '',
        data: data ?? null,
        requestId,
      })),
    );
  }
}
