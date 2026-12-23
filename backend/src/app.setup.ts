import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { json, NextFunction, Request, Response } from 'express';
import { Logger } from 'nestjs-pino';
import { errorCode } from './common/error-code';
import { securityHeaders } from './common/security-headers';
import type { Env } from './config/env';
import { appOrigin } from './modules/auth/csrf.guard';

/** Shared by the server and the end-to-end tests. */
export function configureApp(app: NestExpressApplication): void {
  app.useLogger(app.get(Logger));
  app.setGlobalPrefix('api');
  app.use(securityHeaders);
  // Only the web application may call the API from a browser.
  app.enableCors({
    origin: [appOrigin(app.get<ConfigService<Env, true>>(ConfigService))],
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'X-CSRF-Token', 'X-Request-Id'],
    exposedHeaders: ['X-Request-Id', 'Retry-After'],
    maxAge: 600,
  });
  // A 2 MB CSV, escaped inside JSON, is larger than the default body limit. Only the import routes get more.
  const csvBody = json({ limit: '5mb' });
  app.use('/api/imports', (req: Request, res: Response, next: NextFunction) =>
    csvBody(req, res, (error?: unknown) => {
      if (!error) return next();
      const tooLarge = (error as { type?: string }).type === 'entity.too.large';
      const statusCode = tooLarge ? 413 : 400;
      const message = tooLarge ? 'The file is larger than 2 MB.' : 'The request could not be read.';
      const requestId = (req as Request & { id?: string }).id ?? null;
      res.status(statusCode).json({ success: false, statusCode, code: errorCode(statusCode), message, errorSources: [], requestId });
    }),
  );
  app.disable('x-powered-by');
  // Behind Nginx on the same server: take the client address from its X-Forwarded-For, and from nobody else.
  app.set('trust proxy', 'loopback');
  app.enableShutdownHooks();
}
