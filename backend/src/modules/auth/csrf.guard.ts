import { timingSafeEqual } from 'node:crypto';
import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import type { Env } from '../../config/env';
import { AuthRequest } from './auth-context';
import { IS_PUBLIC } from './public.decorator';

export const CSRF_HEADER = 'x-csrf-token';
const SAFE_METHODS = ['GET', 'HEAD', 'OPTIONS'];

export const appOrigin = (config: ConfigService<Env, true>) => new URL(config.get('APP_URL', { infer: true })).origin;

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/**
 * Writes with a session need the session's CSRF token. Writes without one (sign in, reset, invitation)
 * need the application's own Origin. A wrong Origin is refused in both cases. Runs after SessionGuard.
 */
@Injectable()
export class CsrfGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly config: ConfigService<Env, true>,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<AuthRequest>();
    if (SAFE_METHODS.includes(req.method)) return true;

    const origin = req.headers.origin;
    if (origin !== undefined && origin !== appOrigin(this.config)) throw new ForbiddenException('This request came from another site.');

    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [context.getHandler(), context.getClass()])) {
      if (origin === undefined) throw new ForbiddenException('This request came from another site.');
      return true;
    }
    const token = req.headers[CSRF_HEADER];
    if (!req.auth || typeof token !== 'string' || !same(token, req.auth.csrfSecret)) {
      throw new ForbiddenException('The security token is missing or wrong. Reload the page and try again.');
    }
    return true;
  }
}
