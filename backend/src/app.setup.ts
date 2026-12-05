import type { NestExpressApplication } from '@nestjs/platform-express';
import { Logger } from 'nestjs-pino';

/** Shared by the server and the end-to-end tests. */
export function configureApp(app: NestExpressApplication): void {
  app.useLogger(app.get(Logger));
  app.setGlobalPrefix('api');
  app.disable('x-powered-by');
  // Behind Nginx on the same server: take the client address from its X-Forwarded-For, and from nobody else.
  app.set('trust proxy', 'loopback');
  app.enableShutdownHooks();
}
