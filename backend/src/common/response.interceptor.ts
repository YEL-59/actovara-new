import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import type { Response } from 'express';
import { map, Observable } from 'rxjs';
import { ApiResult } from './api-result';

/** Success envelope (docs/08, section 1). */
@Injectable()
export class ResponseInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const res = context.switchToHttp().getResponse<Response>();
    return next.handle().pipe(
      map((value: unknown) => {
        const result = value instanceof ApiResult ? value : new ApiResult(value ?? null);
        return {
          success: true,
          statusCode: res.statusCode,
          message: result.message,
          ...(result.meta ? { meta: result.meta } : {}),
          data: result.data,
        };
      }),
    );
  }
}
