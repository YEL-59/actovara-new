/**
 * Who may call a route (docs/14, section 5). Every route is either `@Public()` or lists its roles;
 * a route with neither is refused. The organisation always comes from the session.
 */
import { createParamDecorator, ExecutionContext, ForbiddenException, SetMetadata } from '@nestjs/common';
import type { DbContext } from '../../database/db-context';
import type { Role } from '../../generated/prisma/client';
import type { AuthRequest } from './auth-context';

export const ROLES = 'roles';

export const ANY_USER: Role[] = ['platform_admin', 'org_admin', 'manager'];
/** People who work inside an organisation. */
export const ORG_USERS: Role[] = ['org_admin', 'manager'];
export const ORG_ADMIN: Role[] = ['org_admin'];
export const PLATFORM_ADMIN: Role[] = ['platform_admin'];

export const Roles = (...roles: Role[]) => SetMetadata(ROLES, roles);

/**
 * The database context of the signed-in organisation user. Use it for every tenant route; it cannot be
 * influenced by the body, query or headers.
 */
export const Tenant = createParamDecorator((_: unknown, context: ExecutionContext): Extract<DbContext, { scope: 'tenant' }> => {
  const orgId = context.switchToHttp().getRequest<AuthRequest>().auth?.orgId;
  if (!orgId) throw new ForbiddenException('This is only available to organisation users.');
  return { scope: 'tenant', orgId };
});
