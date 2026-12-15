import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { DbContext } from '../../database/db-context';
import type { Performer } from '../audit/audit.service';
import { requestInfo } from '../audit/request-info';
import type { Role } from '../../generated/prisma/client';

/** Who is signed in. Built from the session only, never from request input. */
export interface AuthContext {
  sessionId: string;
  userId: string;
  orgId: string | null;
  role: Role;
  csrfSecret: string;
}

export type AuthRequest = Request & { auth?: AuthContext };

export const dbContextFor = (orgId: string | null): DbContext =>
  orgId ? { scope: 'tenant', orgId } : { scope: 'platform' };

/** The signed-in user and the request, for audit records. */
export const By = createParamDecorator((_: unknown, context: ExecutionContext): Performer => {
  const req = context.switchToHttp().getRequest<AuthRequest>();
  return { userId: req.auth!.userId, request: requestInfo(req) };
});

export const CurrentAuth = createParamDecorator(
  (_: unknown, context: ExecutionContext) => context.switchToHttp().getRequest<AuthRequest>().auth,
);
