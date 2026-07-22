import { HttpException, HttpStatus } from '@nestjs/common';

export class RateLimitException extends HttpException {
  constructor(
    readonly retryAfterSeconds: number,
    readonly limitScope: 'user' | 'feature',
  ) {
    super(
      {
        code: 'RATE_LIMITED',
        message: '请求过于频繁，请稍后重试',
        retryAfterSeconds,
        limitScope,
      },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}
