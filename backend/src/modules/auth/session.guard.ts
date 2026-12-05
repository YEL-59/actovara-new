import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthRequest } from './auth-context';
import { readSessionCookie } from './cookies';
import { IS_PUBLIC } from './public.decorator';
import { NOT_SIGNED_IN, SessionService } from './session.service';

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [context.getHandler(), context.getClass()])) return true;
    const req = context.switchToHttp().getRequest<AuthRequest>();
    const token = readSessionCookie(req);
    if (!token) throw new UnauthorizedException(NOT_SIGNED_IN);
    req.auth = await this.sessions.authenticate(token);
    return true;
  }
}
