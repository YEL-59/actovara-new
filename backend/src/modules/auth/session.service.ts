import { createHash, randomBytes } from 'node:crypto';
import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { runInContext } from '../../database/db-context';
import { PrismaService } from '../../database/prisma.service';
import type { Prisma, Role } from '../../generated/prisma/client';
import type { RequestInfo } from '../audit/request-info';
import { AuthContext, dbContextFor } from './auth-context';

const HOUR = 3_600_000;
export const IDLE_MS = 12 * HOUR;
export const REMEMBER_MS = 30 * 24 * HOUR;
/** The idle timer is written at most this often. */
const TOUCH_MS = 60_000;

export const NOT_SIGNED_IN = 'Sign in to continue.';
export const SUSPENDED = 'Your organisation’s access is suspended. Contact Actovara support.';

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
const randomToken = () => randomBytes(32).toString('base64url');

interface SessionRow {
  session_id: string;
  user_id: string;
  org_id: string | null;
  role: Role;
  user_status: string;
  org_status: string | null;
  csrf_secret: string;
  remember: boolean;
  last_seen_at: Date;
  expires_at: Date;
  revoked_at: Date | null;
}

@Injectable()
export class SessionService {
  constructor(private readonly prisma: PrismaService) {}

  /** Returns the token for the cookie (only its hash is stored) and the session id. */
  async create(tx: Prisma.TransactionClient, user: { id: string; orgId: string | null }, remember: boolean, request: RequestInfo, userAgent: string) {
    const token = randomToken();
    const now = new Date();
    const { id } = await tx.session.create({
      select: { id: true },
      data: {
        userId: user.id,
        orgId: user.orgId,
        tokenHash: hashToken(token),
        csrfSecret: randomToken(),
        ip: request.ip,
        userAgent: userAgent.slice(0, 300),
        remember,
        lastSeenAt: now,
        expiresAt: new Date(now.getTime() + (remember ? REMEMBER_MS : IDLE_MS)),
      },
    });
    return { token, sessionId: id };
  }

  /** Checks the session, the user and the organisation on every request. */
  async authenticate(token: string, now = new Date()): Promise<AuthContext> {
    const [row] = await this.prisma.$queryRaw<SessionRow[]>`SELECT * FROM session_by_hash(${hashToken(token)})`;
    if (!row || row.revoked_at || row.expires_at <= now || row.user_status !== 'active') {
      throw new UnauthorizedException(NOT_SIGNED_IN);
    }
    if (row.org_status === 'suspended') throw new ForbiddenException(SUSPENDED);

    if (now.getTime() - row.last_seen_at.getTime() >= TOUCH_MS) {
      await runInContext(this.prisma, dbContextFor(row.org_id), (tx) =>
        tx.session.updateMany({
          where: { id: row.session_id, revokedAt: null },
          // "Remember me" sessions end on a fixed date; the others move with use.
          data: { lastSeenAt: now, ...(row.remember ? {} : { expiresAt: new Date(now.getTime() + IDLE_MS) }) },
        }),
      );
    }
    return { sessionId: row.session_id, userId: row.user_id, orgId: row.org_id, role: row.role, csrfSecret: row.csrf_secret };
  }

  /** True if this call ended the session. */
  async revoke(tx: Prisma.TransactionClient, sessionId: string): Promise<boolean> {
    const { count } = await tx.session.updateMany({ where: { id: sessionId, revokedAt: null }, data: { revokedAt: new Date() } });
    return count === 1;
  }
}
