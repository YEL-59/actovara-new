import { CanActivate, ExecutionContext, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Role } from '../../generated/prisma/client';
import type { AuthRequest } from './auth-context';
import { IS_PUBLIC } from './public.decorator';
import { ROLES } from './roles';

export const NOT_ALLOWED = 'You do not have permission to do that.';

/** Runs after SessionGuard. The role is read from the database on every request, so changes apply at once. */
@Injectable()
export class RolesGuard implements CanActivate {
  private readonly logger = new Logger('Roles');

  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const allowed = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES, targets);
    if (!allowed?.length) {
      this.logger.error(`${context.getClass().name}.${context.getHandler().name} declares no roles, so it is refused.`);
      throw new ForbiddenException(NOT_ALLOWED);
    }
    const role = context.switchToHttp().getRequest<AuthRequest>().auth?.role;
    if (!role || !allowed.includes(role)) throw new ForbiddenException(NOT_ALLOWED);
    return true;
  }
}
