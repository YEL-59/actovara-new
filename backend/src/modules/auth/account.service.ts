import { randomBytes } from 'node:crypto';
import { BadRequestException, ForbiddenException, GoneException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { hashPassword, passwordIssue } from '../../common/password';
import type { Env } from '../../config/env';
import { runInContext } from '../../database/db-context';
import { PrismaService } from '../../database/prisma.service';
import type { Prisma, Role } from '../../generated/prisma/client';
import { AuditService } from '../audit/audit.service';
import type { RequestInfo } from '../audit/request-info';
import { EmailService } from '../email/email.service';
import { RenderedEmail, renderEmail } from '../email/templates';
import type { TokenKind } from './account.dto';
import { dbContextFor } from './auth-context';
import { clearAttempts } from './login-throttle';
import { hashToken, SessionService, SUSPENDED } from './session.service';
import { userView } from './views';

export const RESET_TTL_MS = 60 * 60_000;
export const INVITE_TTL_MS = 7 * 24 * 60 * 60_000;

const INVALID = 'This link is not valid.';
const USED = 'This link has already been used.';
const EXPIRED = 'This link has expired.';

export interface TokenCheck {
  status: 'valid' | 'expired' | 'used' | 'invalid';
  email?: string;
  name?: string;
  orgName?: string;
  role?: Role;
  expiresAt?: string;
}

interface TokenRow {
  token_id: string;
  user_id: string;
  org_id: string | null;
  expires_at: Date;
  used_at: Date | null;
}

/** An email waiting for its transaction to commit. */
export interface PendingEmail {
  orgId: string | null;
  notificationId: string;
  rendered: RenderedEmail;
}

type Recipient = { id: string; orgId: string | null; name: string; email: string };

/** Invitations and password resets. Links are random, stored only as a hash, expiring and single use. */
@Injectable()
export class AccountService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly email: EmailService,
    private readonly sessions: SessionService,
    private readonly config: ConfigService<Env, true>,
    private readonly audit: AuditService,
  ) {}

  /** Does nothing, silently, for an email that cannot reset. Earlier reset links stop working. */
  async requestReset(address: string): Promise<void> {
    const [found] = await this.prisma.$queryRaw<{ user_id: string; org_id: string | null; user_status: string }[]>`
      SELECT user_id, org_id, user_status FROM auth_user_by_email(${address.trim()})`;
    if (found?.user_status !== 'active') return;

    const pending = await runInContext(this.prisma, dbContextFor(found.org_id), async (tx) => {
      const user = await tx.user.findUniqueOrThrow({ where: { id: found.user_id } });
      await tx.passwordResetToken.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: new Date() } });
      const { token, data } = this.newToken(user, RESET_TTL_MS);
      await tx.passwordResetToken.create({ data });
      const rendered = renderEmail('password_reset', { name: user.name, url: this.link('reset-password', token) });
      return this.queue(tx, 'password_reset', user, rendered);
    });
    await this.send(pending);
  }

  /**
   * Creates an invitation inside the caller's transaction and cancels earlier ones. Pass the result to
   * `send` after the transaction commits. Used by team invites (3.6) and new organisations (7.6).
   */
  async invite(tx: Prisma.TransactionClient, user: Recipient, organisationName: string): Promise<PendingEmail> {
    await tx.inviteToken.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: new Date() } });
    const { token, data } = this.newToken(user, INVITE_TTL_MS);
    await tx.inviteToken.create({ data });
    const rendered = renderEmail('invite', { name: user.name, organisationName, url: this.link('accept-invite', token) });
    return this.queue(tx, 'invite', user, rendered);
  }

  async send(pending: PendingEmail): Promise<void> {
    await this.email.deliver(dbContextFor(pending.orgId), pending.notificationId, () => pending.rendered);
  }

  /** Lets the pages show "expired" or "used" before the form. */
  async check(kind: TokenKind, token: string): Promise<TokenCheck> {
    const row = await this.find(kind, token);
    if (!row) return { status: 'invalid' };
    return runInContext(this.prisma, dbContextFor(row.org_id), async (tx) => {
      const user = await tx.user.findUniqueOrThrow({ where: { id: row.user_id } });
      const org = user.orgId ? await tx.organisation.findUniqueOrThrow({ where: { id: user.orgId } }) : null;
      const status = this.status(kind, row, user.status);
      if (status === 'invalid') return { status };
      return { status, email: user.email, name: user.name, role: user.role, orgName: org?.name, expiresAt: row.expires_at.toISOString() };
    });
  }

  async resetPassword(token: string, password: string, request: RequestInfo): Promise<void> {
    const row = await this.require('password_reset', token);
    await runInContext(this.prisma, dbContextFor(row.org_id), async (tx) => {
      const user = await tx.user.findUniqueOrThrow({ where: { id: row.user_id } });
      this.assertUsable(this.status('password_reset', row, user.status));
      this.assertPassword(password, user.email);
      await this.claim(tx, 'password_reset', row.token_id);
      const now = new Date();
      await tx.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(password) } });
      await tx.passwordResetToken.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: now } });
      await clearAttempts(tx, user.email);
      // Whoever knew the old password is signed out.
      await tx.session.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: now } });
      await this.audit.recordBy(tx, { userId: user.id, request }, { action: 'update', entityType: 'user', entityId: user.id, summary: `${user.name} reset their password` });
    });
  }

  async acceptInvite(input: { token: string; name: string; password: string }, request: RequestInfo, userAgent: string) {
    const row = await this.require('invite', input.token);
    return runInContext(this.prisma, dbContextFor(row.org_id), async (tx) => {
      const invited = await tx.user.findUniqueOrThrow({ where: { id: row.user_id } });
      this.assertUsable(this.status('invite', row, invited.status));
      if (invited.orgId) {
        const org = await tx.organisation.findUniqueOrThrow({ where: { id: invited.orgId } });
        if (org.status === 'suspended') throw new ForbiddenException(SUSPENDED);
      }
      this.assertPassword(input.password, invited.email);
      await this.claim(tx, 'invite', row.token_id);
      const user = await tx.user.update({
        where: { id: invited.id },
        data: { name: input.name, passwordHash: await hashPassword(input.password), status: 'active', lastLoginAt: new Date() },
      });
      const { token: sessionToken, sessionId } = await this.sessions.create(tx, user, false, request, userAgent);
      const by = { userId: user.id, request };
      await this.audit.recordBy(tx, by, { action: 'update', entityType: 'user', entityId: user.id, summary: `${user.name} accepted their invitation` });
      await this.audit.recordBy(tx, by, { action: 'login', entityType: 'session', entityId: sessionId, summary: `${user.name} signed in` });
      return { sessionToken, user: userView(user) };
    });
  }

  private async find(kind: TokenKind, token: string): Promise<TokenRow | undefined> {
    const hash = hashToken(token);
    const rows =
      kind === 'invite'
        ? await this.prisma.$queryRaw<TokenRow[]>`SELECT * FROM invite_by_hash(${hash})`
        : await this.prisma.$queryRaw<TokenRow[]>`SELECT * FROM reset_by_hash(${hash})`;
    return rows[0];
  }

  private async require(kind: TokenKind, token: string): Promise<TokenRow> {
    const row = await this.find(kind, token);
    if (!row) throw new NotFoundException(INVALID);
    return row;
  }

  private status(kind: TokenKind, row: TokenRow, userStatus: string): TokenCheck['status'] {
    if (row.used_at || (kind === 'invite' && userStatus === 'active')) return 'used';
    if (userStatus !== (kind === 'invite' ? 'invited' : 'active')) return 'invalid';
    return row.expires_at <= new Date() ? 'expired' : 'valid';
  }

  private assertUsable(status: TokenCheck['status']): void {
    if (status === 'used') throw new GoneException(USED);
    if (status === 'expired') throw new GoneException(EXPIRED);
    if (status === 'invalid') throw new NotFoundException(INVALID);
  }

  private assertPassword(password: string, email: string): void {
    const issue = passwordIssue(password, email);
    if (issue) throw new BadRequestException({ message: issue, errorSources: [{ path: 'password', message: issue }] });
  }

  /** Marks the link used. Of two simultaneous requests only one succeeds. */
  private async claim(tx: Prisma.TransactionClient, kind: TokenKind, id: string): Promise<void> {
    const args = { where: { id, usedAt: null, expiresAt: { gt: new Date() } }, data: { usedAt: new Date() } };
    const { count } = kind === 'invite' ? await tx.inviteToken.updateMany(args) : await tx.passwordResetToken.updateMany(args);
    if (count !== 1) throw new GoneException(USED);
  }

  private newToken(user: Recipient, ttl: number) {
    const token = randomBytes(32).toString('base64url');
    return { token, data: { userId: user.id, orgId: user.orgId, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + ttl) } };
  }

  private link(page: 'reset-password' | 'accept-invite', token: string): string {
    return new URL(`/${page}/${token}`, this.config.get('APP_URL', { infer: true })).toString();
  }

  private async queue(tx: Prisma.TransactionClient, type: 'invite' | 'password_reset', user: Recipient, rendered: RenderedEmail): Promise<PendingEmail> {
    const id = await this.email.queue(tx, { orgId: user.orgId, type, to: user.email, subject: rendered.subject, userId: user.id, entityType: 'user', entityId: user.id });
    return { orgId: user.orgId, notificationId: id!, rendered };
  }
}
