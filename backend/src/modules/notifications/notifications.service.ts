import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { DbContext, runInContext } from '../../database/db-context';
import { PrismaService } from '../../database/prisma.service';
import type { EmailStatus, NotificationLog, NotificationType, Prisma } from '../../generated/prisma/client';
import { AuditService, changes, Performer } from '../audit/audit.service';
import type { RequestInfo } from '../audit/request-info';
import { FILE_SIGNING_SECRET } from '../files/files.service';
import { NotificationPrefs, readPrefs } from './preferences';
import { readUnsubscribe } from './unsubscribe-token';

type TenantContext = Extract<DbContext, { scope: 'tenant' }>;

const INVALID = 'This link is not valid.';

const logView = (row: NotificationLog) => ({
  _id: row.id,
  userId: row.userId ?? undefined,
  recipientEmail: row.recipientEmail,
  type: row.type,
  subject: row.subject,
  entityType: row.entityType ?? undefined,
  entityId: row.entityId ?? undefined,
  threshold: row.threshold ?? undefined,
  status: row.status,
  sentAt: row.sentAt?.toISOString(),
  createdAt: row.createdAt.toISOString(),
});

@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(FILE_SIGNING_SECRET) private readonly secret: string,
  ) {}

  preferences(tenant: TenantContext, userId: string): Promise<NotificationPrefs> {
    return runInContext(this.prisma, tenant, async (tx) => {
      const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { notificationPrefs: true } });
      return readPrefs(user.notificationPrefs);
    });
  }

  updatePreferences(tenant: TenantContext, input: Partial<NotificationPrefs>, by: Performer): Promise<NotificationPrefs> {
    return runInContext(this.prisma, tenant, async (tx) => {
      const user = await tx.user.findUniqueOrThrow({ where: { id: by.userId } });
      const before = readPrefs(user.notificationPrefs);
      const after: NotificationPrefs = {
        thresholds: input.thresholds ? [...new Set(input.thresholds)].sort((a, b) => b - a) : before.thresholds,
        overdueActions: input.overdueActions ?? before.overdueActions,
        unsubscribed: input.unsubscribed ?? before.unsubscribed,
      };
      const difference = changes({ ...before }, { ...after });
      if (difference) {
        await this.save(tx, user.id, after);
        await this.audit.recordBy(tx, by, { action: 'update', entityType: 'user', entityId: user.id, summary: 'Changed notification preferences', ...difference });
      }
      return after;
    });
  }

  async log(tenant: TenantContext, query: { type?: NotificationType; status?: EmailStatus; page?: number; limit?: number }) {
    const limit = query.limit ?? 25;
    const where: Prisma.NotificationLogWhereInput = { orgId: tenant.orgId, type: query.type, status: query.status };
    return runInContext(this.prisma, tenant, async (tx) => {
      const total = await tx.notificationLog.count({ where });
      const totalPage = Math.max(1, Math.ceil(total / limit));
      const page = Math.min(query.page ?? 1, totalPage);
      const rows = await tx.notificationLog.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * limit, take: limit });
      return { items: rows.map(logView), meta: { page, limit, total, totalPage } };
    });
  }

  /** The link in a reminder email. Safe to follow twice. Invitations and password resets are not affected. */
  async unsubscribe(token: string, request: RequestInfo): Promise<void> {
    const claim = readUnsubscribe(token, this.secret);
    if (!claim) throw new NotFoundException(INVALID);
    await runInContext(this.prisma, { scope: 'tenant', orgId: claim.orgId }, async (tx) => {
      const user = await tx.user.findFirst({ where: { id: claim.userId, orgId: claim.orgId } });
      if (!user) throw new NotFoundException(INVALID);
      const before = readPrefs(user.notificationPrefs);
      if (before.unsubscribed) return;
      await this.save(tx, user.id, { ...before, unsubscribed: true });
      await this.audit.record(tx, {
        orgId: claim.orgId,
        actor: { id: user.id, name: user.name, role: user.role },
        action: 'update',
        entityType: 'user',
        entityId: user.id,
        summary: 'Unsubscribed from reminder emails using the email link',
        before: { unsubscribed: false },
        after: { unsubscribed: true },
        request,
      });
    });
  }

  private async save(tx: Prisma.TransactionClient, userId: string, prefs: NotificationPrefs): Promise<void> {
    await tx.user.update({ where: { id: userId }, data: { notificationPrefs: { ...prefs } } });
  }
}
