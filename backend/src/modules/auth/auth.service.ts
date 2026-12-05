import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { hashPassword, verifyPassword } from '../../common/password';
import { runInContext } from '../../database/db-context';
import { PrismaService } from '../../database/prisma.service';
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

/** Audit records are task 3.7. */
@Injectable()
export class AuthService {
  /** Checked when there is no real hash, so an unknown email takes as long as a wrong password. */
  private readonly decoy = hashPassword('decoy-value-that-is-never-accepted-1');

  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionService,
  ) {}

  async login(input: LoginDto, request: RequestInfo, userAgent: string): Promise<{ token: string; payload: AuthPayload }> {
    const attempt = await countAttempt(this.prisma, input.email);
    if (attempt.already_locked) throw lockedError(attempt.locked_until!);

    const [found] = await this.prisma.$queryRaw<LoginRow[]>`SELECT * FROM auth_user_by_email(${input.email.trim()})`;
    const passwordMatches = await verifyPassword(found?.password_hash ?? (await this.decoy), input.password);
    // Unknown, wrong password, invited and deactivated users all get the same answer.
    if (!found?.password_hash || !passwordMatches || found.user_status !== 'active') {
      if (attempt.locked_until) throw lockedError(attempt.locked_until);
      const left = MAX_FAILED_LOGINS - attempt.attempts;
      const warning = left <= 3 ? ` ${left} attempt${left === 1 ? '' : 's'} left before sign-in is locked for ${LOCK_MINUTES} minutes.` : '';
      throw new UnauthorizedException(WRONG_CREDENTIALS + warning);
    }
    await clearAttempts(this.prisma, input.email);
    // Said only to someone who knows the password.
    if (found.org_status === 'suspended') throw new ForbiddenException(SUSPENDED);

    return runInContext(this.prisma, dbContextFor(found.org_id), async (tx) => {
      const user = await tx.user.update({ where: { id: found.user_id }, data: { lastLoginAt: new Date() } });
      const token = await this.sessions.create(tx, user, input.remember ?? false, request, userAgent);
      const org = user.orgId ? await tx.organisation.findUniqueOrThrow({ where: { id: user.orgId } }) : null;
      return { token, payload: { user: userView(user), org: org && organisationView(org) } };
    });
  }

  async me(auth: AuthContext): Promise<AuthPayload> {
    return runInContext(this.prisma, dbContextFor(auth.orgId), async (tx) => {
      const user = await tx.user.findUniqueOrThrow({ where: { id: auth.userId } });
      const org = auth.orgId ? await tx.organisation.findUniqueOrThrow({ where: { id: auth.orgId } }) : null;
      return { user: userView(user), org: org && organisationView(org) };
    });
  }
}
