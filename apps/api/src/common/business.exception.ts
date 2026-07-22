import { HttpException, HttpStatus } from '@nestjs/common';

export type BusinessErrorCode =
  | 'AUTH_EXPIRED'
  | 'AUTH_FORBIDDEN'
  | 'INVITATION_REQUIRED'
  | 'VALIDATION_ERROR'
  | 'MODEL_UNAVAILABLE'
  | 'INSUFFICIENT_CREDITS'
  | 'TASK_NOT_FOUND'
  | 'TASK_NOT_RETRYABLE'
  | 'RATE_LIMITED'
  | 'SERVER_ERROR';

export class BusinessException extends HttpException {
  constructor(
    public readonly code: BusinessErrorCode | string,
    message: string,
    status: HttpStatus = HttpStatus.BAD_REQUEST,
  ) {
    super({ code, message }, status);
  }
}
