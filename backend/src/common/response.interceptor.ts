import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import type { Request, Response } from 'express';
import { map, Observable } from 'rxjs';
import { ApiResult } from './api-result';

/** Success envelope (docs/08, section 1). Every success carries the request ID so it can be matched to logs (QA-021). */
@Injectable()
export class ResponseInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const res = http.getResponse<Response>();
    const req = http.getRequest<Request & { id?: string }>();
    return next.handle().pipe(
      map((value: unknown) => {
        const result = value instanceof ApiResult ? value : new ApiResult(value ?? null);
        return {
          success: true,
          statusCode: res.statusCode,
          message: result.message,
          requestId: req.id ?? null,
          ...(result.meta ? { meta: result.meta } : {}),
          data: result.data,
        };
      }),
    );
  }
}
