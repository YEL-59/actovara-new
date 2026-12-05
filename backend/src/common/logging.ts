import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Params } from 'nestjs-pino';

const TOKEN_PATHS = /(\/(?:public\/(?:share|action-links|unsubscribe)|auth\/tokens|files)\/)[^/?]+/;
const SAFE_REQUEST_ID = /^[A-Za-z0-9-]{8,64}$/;

/** Secret tokens in URLs must never reach the logs (docs/14, section 6). */
export function maskUrl(url: string): string {
  return url.replace(TOKEN_PATHS, '$1[redacted]');
}

export function requestId(req: IncomingMessage, res: ServerResponse): string {
  const given = req.headers['x-request-id'];
  const id = typeof given === 'string' && SAFE_REQUEST_ID.test(given) ? given : randomUUID();
  res.setHeader('X-Request-Id', id);
  return id;
}

export function loggerParams(level: string): Params {
  return {
    pinoHttp: {
      level,
      genReqId: requestId,
      // Only these fields are logged: no headers, cookies or bodies.
      serializers: {
        req: (req: { id: string; method: string; url: string; remoteAddress?: string }) => ({
          id: req.id,
          method: req.method,
          url: maskUrl(req.url),
          remoteAddress: req.remoteAddress,
        }),
        res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
      },
    },
  };
}
