import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { Request, Response } from 'express';
import { errorCode } from './error-code';

export interface ErrorSource {
  path: string;
  message: string;
}

const GENERIC_500 = 'Something went wrong. Please try again.';
const ROUTE_NOT_FOUND = 'The requested address does not exist.';

/** Error envelope (docs/08, section 1). Internal details are logged, never returned. */
@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger('ErrorFilter');

  catch(error: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const req = http.getRequest<Request & { id?: string }>();
    const res = http.getResponse<Response>();

    let statusCode = 500;
    let message = GENERIC_500;
    let errorSources: ErrorSource[] = [];

    if (error instanceof HttpException) {
      statusCode = error.getStatus();
      const body = error.getResponse();
      if (typeof body === 'string') {
        message = body;
      } else {
        const detail = body as { message?: string | string[]; errorSources?: ErrorSource[] };
        message = Array.isArray(detail.message) ? detail.message.join('; ') : (detail.message ?? error.message);
        errorSources = detail.errorSources ?? [];
      }
      // Nest's default text leaks the method and path ("Cannot GET /api/x"). Return a plain message instead.
      if (statusCode === 404 && /^Cannot (GET|POST|PATCH|PUT|DELETE|HEAD|OPTIONS) /.test(message)) message = ROUTE_NOT_FOUND;
    }

    if (statusCode >= 500 && !(error instanceof HttpException)) {
      this.logger.error({ requestId: req.id, err: error }, 'Unhandled error');
    }

    res.status(statusCode).json({
      success: false,
      statusCode,
      code: errorCode(statusCode),
      message,
      errorSources,
      requestId: req.id ?? null,
    });
  }
}
