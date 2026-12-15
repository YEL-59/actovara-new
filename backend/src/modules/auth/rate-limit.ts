import { CanActivate, ExecutionContext, HttpException, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';

export type RateClass = 'sensitive' | 'general';
/** Requests per minute for one client address (docs/14, section 6). */
export const RATE_LIMITS: Record<RateClass, number> = { sensitive: 10, general: 120 };
const WINDOW_MS = 60_000;
const RATE_CLASS = 'rateClass';
const RATE_LIMIT = 'rateLimit';

/** Routes that check a secret or send email. */
export const Sensitive = () => SetMetadata(RATE_CLASS, 'sensitive');

/** Explicit per-minute limit for any route (e.g. signed file downloads). */
export const RateLimit = (perMinute: number) => SetMetadata(RATE_LIMIT, perMinute);

/** Fixed one-minute windows in memory: correct for one server process, which is how the API is deployed. */
@Injectable()
export class RateLimiter {
  private readonly windows = new Map<string, { count: number; resetAt: number }>();

  /** Returns null if allowed, otherwise the seconds to wait. */
  hit(key: string, limit: number, now = Date.now()): number | null {
    if (this.windows.size > 10_000) {
      for (const [k, w] of this.windows) if (w.resetAt <= now) this.windows.delete(k);
    }
    let window = this.windows.get(key);
    if (!window || window.resetAt <= now) {
      window = { count: 0, resetAt: now + WINDOW_MS };
      this.windows.set(key, window);
    }
    window.count += 1;
    return window.count > limit ? Math.ceil((window.resetAt - now) / 1000) : null;
  }
}

/** Limits `/api/auth` routes and any route decorated with `@RateLimit()`. Runs before the session is looked up. */
@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly limiter: RateLimiter,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    const custom = this.reflector.getAllAndOverride<number | undefined>(RATE_LIMIT, [context.getHandler(), context.getClass()]);
    if (custom === undefined && !/^\/api\/auth\//i.test(req.path)) return true;
    const rate = this.reflector.get<RateClass | undefined>(RATE_CLASS, context.getHandler()) ?? 'general';
    const limit = custom ?? RATE_LIMITS[rate];
    // The handler name, not the URL, so changing a token in the path does not start a new count.
    const wait = this.limiter.hit(`${context.getClass().name}.${context.getHandler().name}:${req.ip}`, limit);
    if (wait === null) return true;
    context.switchToHttp().getResponse<Response>().setHeader('Retry-After', String(wait));
    throw new HttpException('Too many requests. Wait a minute and try again.', 429);
  }
}
