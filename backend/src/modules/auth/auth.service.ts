import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { hashPassword, verifyPassword } from '../../common/password';
import { runInContext } from '../../database/db-context';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { RequestInfo } from '../audit/request-info';
import { AuthContext, dbContextFor } from './auth-context';
import type { LoginDto } from './login.dto';
import { clearAttempts, countAttempt, LOCK_MINUTES, lockedError, MAX_FAILED_LOGINS } from './login-throttle';
import { SessionService, SUSPENDED } from './session.service';
import { AuthPayload, organisationView, userView } from './views';

export const WRONG_CREDENTIALS = 'The email or password is incorrect.';

interface LoginRow {
  user_id: string;
  org_id: string | null;
  user_status: string;
  password_hash: string | null;
  org_status: string | null;
}

@Injectable()
export class AuthService {
  /** Checked when there is no real hash, so an unknown email takes as long as a wrong password. */
  private readonly decoy = hashPassword('decoy-value-that-is-never-accepted-1');

  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
  ) {}

  async login(input: LoginDto, request: RequestInfo, userAgent: string): Promise<{ token: string; payload: AuthPayload }> {
    const attempt = await countAttempt(this.prisma, input.email);
    const [found] = await this.prisma.$queryRaw<LoginRow[]>`SELECT * FROM auth_user_by_email(${input.email.trim()})`;
    if (attempt.already_locked) {
      await this.recordFailure(found, 'account locked', request);
      throw lockedError(attempt.locked_until!);
    }
    const passwordMatches = await verifyPassword(found?.password_hash ?? (await this.decoy), input.password);
    // Unknown, wrong password, invited and deactivated users all get the same answer.
    if (!found?.password_hash || !passwordMatches || found.user_status !== 'active') {
      await this.recordFailure(found, attempt.locked_until ? 'account locked' : 'not accepted', request);
      if (attempt.locked_until) throw lockedError(attempt.locked_until);
      const left = MAX_FAILED_LOGINS - attempt.attempts;
      const warning = left <= 3 ? ` ${left} attempt${left === 1 ? '' : 's'} left before sign-in is locked for ${LOCK_MINUTES} minutes.` : '';
      throw new UnauthorizedException(WRONG_CREDENTIALS + warning);
    }
    await clearAttempts(this.prisma, input.email);
    // Said only to someone who knows the password.
    if (found.org_status === 'suspended') {
      await this.recordFailure(found, 'organisation suspended', request);
      throw new ForbiddenException(SUSPENDED);
    }

    return runInContext(this.prisma, dbContextFor(found.org_id), async (tx) => {
      const user = await tx.user.update({ where: { id: found.user_id }, data: { lastLoginAt: new Date() } });
      const { token, sessionId } = await this.sessions.create(tx, user, input.remember ?? false, request, userAgent);
      await this.audit.recordBy(tx, { userId: user.id, request }, { action: 'login', entityType: 'session', entityId: sessionId, summary: `${user.name} signed in` });
      const org = user.orgId ? await tx.organisation.findUniqueOrThrow({ where: { id: user.orgId } }) : null;
      return { token, payload: { user: userView(user), org: org && organisationView(org) } };
    });
  }

  async logout(auth: AuthContext, request: RequestInfo): Promise<void> {
    await runInContext(this.prisma, dbContextFor(auth.orgId), async (tx) => {
      if (!(await this.sessions.revoke(tx, auth.sessionId))) return;
      await this.audit.recordBy(tx, { userId: auth.userId, request }, { action: 'logout', entityType: 'session', entityId: auth.sessionId, summary: 'Signed out' });
    });
  }

  /** The attempted address is not recorded: it may belong to nobody here. */
  private async recordFailure(found: LoginRow | undefined, reason: string, request: RequestInfo): Promise<void> {
    const entry = { action: 'login_failed' as const, entityType: 'session' as const, summary: `Failed sign-in attempt (${reason})` };
    await runInContext(this.prisma, dbContextFor(found?.org_id ?? null), (tx) =>
      found
        ? this.audit.recordBy(tx, { userId: found.user_id, request }, entry)
        : this.audit.record(tx, { ...entry, orgId: null, actor: { name: 'Unknown visitor', role: 'system' }, request }),
    );
  }

  async me(auth: AuthContext): Promise<AuthPayload> {
    return runInContext(this.prisma, dbContextFor(auth.orgId), async (tx) => {
      const user = await tx.user.findUniqueOrThrow({ where: { id: auth.userId } });
      const org = auth.orgId ? await tx.organisation.findUniqueOrThrow({ where: { id: auth.orgId } }) : null;
      return { user: userView(user), org: org && organisationView(org) };
    });
  }
}
