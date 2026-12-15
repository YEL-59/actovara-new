import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { BackgroundTasks } from '../../common/background';
import { DbContext, runInContext } from '../../database/db-context';
import { PrismaService } from '../../database/prisma.service';
import type { Organisation, Prisma, User } from '../../generated/prisma/client';
import { AuditService, changes, Performer } from '../audit/audit.service';
import { DEFAULT_PREFS } from '../notifications/preferences';
import { AccountService, PendingEmail } from '../auth/account.service';
import { userView } from '../auth/views';
import type { InviteDto, UpdateMemberDto } from './team.dto';

type Tenant = Extract<DbContext, { scope: 'tenant' }>;
const ROLE_NAME = { org_admin: 'Org Admin', manager: 'Manager' } as const;
const EMAIL_TAKEN = 'That email address is already in use.';

/**
 * Team members of one organisation. A seat is taken by every user who is not deactivated, including
 * people who have not accepted yet. Every change is audited in the same transaction.
 */
@Injectable()
export class TeamService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accounts: AccountService,
    private readonly background: BackgroundTasks,
    private readonly audit: AuditService,
  ) {}

  async list(tenant: Tenant) {
    return runInContext(this.prisma, tenant, async (tx) => {
      const org = await tx.organisation.findUniqueOrThrow({ where: { id: tenant.orgId } });
      const users = await tx.user.findMany({ where: { orgId: tenant.orgId }, orderBy: [{ createdAt: 'asc' }, { name: 'asc' }] });
      return { users: users.map(userView), seatLimit: org.seatLimit, activeCount: users.filter((u) => u.status !== 'deactivated').length };
    });
  }

  /** Active users, for owner and manager pickers. */
  async assignees(tenant: Tenant) {
    const users = await runInContext(this.prisma, tenant, (tx) =>
      tx.user.findMany({ where: { orgId: tenant.orgId, status: 'active' }, orderBy: { name: 'asc' } }),
    );
    return users.map(userView);
  }

  async invite(tenant: Tenant, input: InviteDto, by: Performer) {
    const email = input.email.toLowerCase();
    return this.change(tenant, async (tx, org) => {
      // Emails are unique across all organisations; this lookup sees them without exposing any record.
      const [taken] = await tx.$queryRaw<unknown[]>`SELECT 1 AS found FROM auth_user_by_email(${email})`;
      if (taken) throw new BadRequestException({ message: EMAIL_TAKEN, errorSources: [{ path: 'email', message: EMAIL_TAKEN }] });
      await this.assertFreeSeat(tx, org);
      const user = await tx.user.create({
        data: { orgId: org.id, name: input.name, email, role: input.role, status: 'invited', notificationPrefs: { ...DEFAULT_PREFS } },
      });
      await this.audit.recordBy(tx, by, {
        action: 'create', entityType: 'user', entityId: user.id,
        summary: `Invited ${user.name} as ${ROLE_NAME[input.role]}`,
        after: { name: user.name, email: user.email, role: user.role },
      });
      return { user, email: await this.accounts.invite(tx, user, org.name) };
    });
  }

  async resendInvite(tenant: Tenant, userId: string, by: Performer) {
    return this.change(tenant, async (tx, org) => {
      const user = await this.member(tx, org.id, userId);
      if (user.status !== 'invited') throw new ConflictException('This person is not waiting for an invitation.');
      await this.audit.recordBy(tx, by, { action: 'update', entityType: 'user', entityId: user.id, summary: `Resent the invitation to ${user.name}` });
      return { user, email: await this.accounts.invite(tx, user, org.name) };
    });
  }

  async update(tenant: Tenant, userId: string, input: UpdateMemberDto, by: Performer) {
    return this.change(tenant, async (tx, org) => {
      const user = await this.member(tx, org.id, userId);
      const losesAdmin = user.role === 'org_admin' && user.status === 'active' && (input.role === 'manager' || input.status === 'deactivated');
      if (losesAdmin) {
        const admins = await tx.user.count({ where: { orgId: org.id, role: 'org_admin', status: 'active' } });
        if (admins <= 1) throw new ConflictException('The organisation needs at least one active Org Admin.');
      }

      let status = user.status;
      let invitation: PendingEmail | undefined;
      const now = new Date();
      if (input.status === 'deactivated' && user.status !== 'deactivated') {
        status = 'deactivated';
        // Access ends now: open sessions and unused links stop working.
        await tx.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: now } });
        await tx.inviteToken.updateMany({ where: { userId, usedAt: null }, data: { usedAt: now } });
        await tx.passwordResetToken.updateMany({ where: { userId, usedAt: null }, data: { usedAt: now } });
      } else if (input.status === 'active') {
        if (user.status === 'invited') throw new ConflictException('This person has not accepted their invitation yet.');
        if (user.status === 'deactivated') {
          await this.assertFreeSeat(tx, org);
          // Someone who never set a password goes back to invited, with a new link.
          status = user.passwordHash ? 'active' : 'invited';
        }
      }

      const updated = await tx.user.update({ where: { id: userId }, data: { role: input.role, status } });
      if (status === 'invited' && user.status === 'deactivated') invitation = await this.accounts.invite(tx, updated, org.name);
      const changed = changes({ role: user.role, status: user.status }, { role: updated.role, status: updated.status });
      if (changed) {
        const what = Object.entries(changed.after).map(([key, value]) => `${key} ${value === 'org_admin' ? 'Org Admin' : value}`).join(', ');
        await this.audit.recordBy(tx, by, { action: 'update', entityType: 'user', entityId: userId, summary: `Updated ${updated.name}: ${what}`, ...changed });
      }
      return { user: updated, email: invitation };
    });
  }

  /** One change at a time per organisation, so two requests cannot both take the last seat. */
  private async change(tenant: Tenant, work: (tx: Prisma.TransactionClient, org: Organisation) => Promise<{ user: User; email?: PendingEmail }>) {
    const result = await runInContext(this.prisma, tenant, async (tx) => {
      await tx.$queryRaw`SELECT 1 AS locked FROM organisations WHERE id = ${tenant.orgId}::uuid FOR UPDATE`;
      return work(tx, await tx.organisation.findUniqueOrThrow({ where: { id: tenant.orgId } }));
    });
    const { email } = result;
    if (email) this.background.run('invite', () => this.accounts.send(email));
    return userView(result.user);
  }

  private async assertFreeSeat(tx: Prisma.TransactionClient, org: Organisation): Promise<void> {
    const used = await tx.user.count({ where: { orgId: org.id, status: { not: 'deactivated' } } });
    if (used >= org.seatLimit) throw new ConflictException(`All ${org.seatLimit} seats are in use. Deactivate a user first.`);
  }

  private async member(tx: Prisma.TransactionClient, orgId: string, userId: string): Promise<User> {
    const user = await tx.user.findFirst({ where: { id: userId, orgId } });
    if (!user) throw new NotFoundException('Team member not found');
    return user;
  }
}
