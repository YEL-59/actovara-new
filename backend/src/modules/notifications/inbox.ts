import { Controller, Get, HttpCode, HttpStatus, Injectable, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsIn, IsInt, Max, Min } from 'class-validator';
import { ApiResult, paginate } from '../../common/api-result';
import { DbContext, runInContext } from '../../database/db-context';
import { PrismaService } from '../../database/prisma.service';
import type { InboxNotification } from '../../generated/prisma/client';
import { By } from '../auth/auth-context';
import { ORG_USERS, Roles, Tenant } from '../auth/roles';
import { optional } from '../organisations/settings.dto';
import type { Performer } from '../audit/audit.service';

type TenantContext = Extract<DbContext, { scope: 'tenant' }>;

export class InboxQueryDto {
  @optional() @Type(() => Number) @IsInt() @Min(1) @Max(10_000)
  page?: number;

  @optional() @Type(() => Number) @IsInt() @Min(1) @Max(100)
  limit?: number;

  @optional() @IsIn(['true', 'false'])
  unread?: 'true' | 'false';
}

const view = (row: InboxNotification) => ({
  _id: row.id,
  kind: row.kind,
  title: row.title,
  body: row.body,
  link: row.link ?? undefined,
  createdAt: row.createdAt.toISOString(),
  readAt: row.readAt?.toISOString() ?? null,
});

/** The signed-in user's own in-app notifications. Every query filters by user and organisation. */
@Injectable()
export class InboxService {
  constructor(private readonly prisma: PrismaService) {}

  async list(tenant: TenantContext, userId: string, query: InboxQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const where = { orgId: tenant.orgId, userId, ...(query.unread === 'true' ? { readAt: null } : {}) };
    return runInContext(this.prisma, tenant, async (tx) => {
      const total = await tx.inboxNotification.count({ where });
      const rows = await tx.inboxNotification.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      });
      const unread = await tx.inboxNotification.count({ where: { orgId: tenant.orgId, userId, readAt: null } });
      const { meta } = paginate(new Array<null>(total), page, limit);
      return { items: rows.map(view), unread, meta };
    });
  }

  async unreadCount(tenant: TenantContext, userId: string): Promise<number> {
    return runInContext(this.prisma, tenant, (tx) => tx.inboxNotification.count({ where: { orgId: tenant.orgId, userId, readAt: null } }));
  }

  async markRead(tenant: TenantContext, userId: string, id: string): Promise<number> {
    return runInContext(this.prisma, tenant, async (tx) => {
      const row = await tx.inboxNotification.findFirst({ where: { id, orgId: tenant.orgId, userId }, select: { id: true } });
      if (!row) throw new NotFoundException('Notification not found');
      await tx.inboxNotification.updateMany({ where: { id, orgId: tenant.orgId, userId, readAt: null }, data: { readAt: new Date() } });
      return tx.inboxNotification.count({ where: { orgId: tenant.orgId, userId, readAt: null } });
    });
  }

  async markAllRead(tenant: TenantContext, userId: string): Promise<number> {
    return runInContext(this.prisma, tenant, async (tx) => {
      await tx.inboxNotification.updateMany({ where: { orgId: tenant.orgId, userId, readAt: null }, data: { readAt: new Date() } });
      return 0;
    });
  }
}

@Roles(...ORG_USERS)
@Controller('notifications/inbox')
export class InboxController {
  constructor(private readonly inbox: InboxService) {}

  @Get()
  async list(@Tenant() tenant: TenantContext, @Query() query: InboxQueryDto, @By() by: Performer) {
    const { items, unread, meta } = await this.inbox.list(tenant, by.userId, query);
    return new ApiResult({ items, unread }, 'OK', meta);
  }

  @Get('unread-count')
  async unreadCount(@Tenant() tenant: TenantContext, @By() by: Performer) {
    return new ApiResult({ unread: await this.inbox.unreadCount(tenant, by.userId) }, 'OK');
  }

  @Patch(':id/read')
  async markRead(@Tenant() tenant: TenantContext, @Param('id', new ParseUUIDPipe()) id: string, @By() by: Performer) {
    return new ApiResult({ unread: await this.inbox.markRead(tenant, by.userId, id) }, 'Marked as read');
  }

  @Post('read-all')
  @HttpCode(HttpStatus.OK)
  async markAllRead(@Tenant() tenant: TenantContext, @By() by: Performer) {
    await this.inbox.markAllRead(tenant, by.userId);
    return new ApiResult({ unread: 0 }, 'All notifications marked as read');
  }
}
