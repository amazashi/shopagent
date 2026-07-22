import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { createRequestId } from './request-id.util';

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
    const path = request.path;
    const rawRoute = path === '/health' || path === '/health/ready' || path.startsWith('/admin');

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();

      if (rawRoute) {
        response.status(status).json(body);
        return;
      }

      const requestId = createRequestId(request.header('x-request-id'));
      const payload =
        typeof body === 'object' && body !== null
          ? (body as {
              code?: string;
              message?: string | string[];
              retryAfterSeconds?: number;
              limitScope?: string;
            })
          : { message: String(body) };

      const message = Array.isArray(payload.message)
        ? payload.message.join('; ')
        : payload.message ?? exception.message;

      if (status === HttpStatus.TOO_MANY_REQUESTS && payload.retryAfterSeconds) {
        response.setHeader('Retry-After', String(payload.retryAfterSeconds));
      }

      response.status(status).json({
        code: payload.code ?? (status === 401 ? 'AUTH_EXPIRED' : 'VALIDATION_ERROR'),
        message,
        data:
          status === HttpStatus.TOO_MANY_REQUESTS
            ? {
                retryAfterSeconds: payload.retryAfterSeconds ?? 1,
                limitScope: payload.limitScope ?? 'user',
              }
            : null,
        requestId,
      });
      return;
    }

    if (rawRoute) {
      response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
        statusCode: 500,
        message: 'Internal server error',
      });
      return;
    }

    const requestId = createRequestId(request.header('x-request-id'));
    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      code: 'SERVER_ERROR',
      message: 'Internal server error',
      data: null,
      requestId,
    });
  }
}
