import { Controller, Get, Injectable, Module, Query } from '@nestjs/common';
import { Transform, Type } from 'class-transformer';
import { IsEnum, IsInt, IsString, IsUUID, Matches, Max, MaxLength, Min } from 'class-validator';
import { ApiResult, paginate } from '../../common/api-result';
import { DbContext, runInContext } from '../../database/db-context';
import { PrismaService } from '../../database/prisma.service';
import { AuditEntity, AuditLog, AuditVerb, Prisma } from '../../generated/prisma/client';
import { AuthContext, CurrentAuth, dbContextFor } from '../auth/auth-context';
import { Roles } from '../auth/roles';
import { optional, trim } from '../organisations/settings.dto';

const DATE = /^\d{4}-\d{2}-\d{2}(T[0-9:.]+(Z|[+-]\d{2}:\d{2}))?$/;

export class AuditQueryDto {
  @optional() @IsEnum(AuditEntity)
  entityType?: AuditEntity;

  @optional() @IsUUID()
  entityId?: string;

  @optional() @IsUUID()
  actorId?: string;

  @optional() @IsEnum(AuditVerb)
  action?: AuditVerb;

  @optional() @Matches(DATE, { message: 'Enter a real date.' })
  from?: string;

  @optional() @Matches(DATE, { message: 'Enter a real date.' })
  to?: string;

  @optional() @Transform(trim) @IsString() @MaxLength(200)
  search?: string;

  /** Platform support view only. Ignored for an organisation. */
  @optional() @IsUUID()
  orgId?: string;

  @optional() @Type(() => Number) @IsInt() @Min(1) @Max(100_000)
  page?: number;

  @optional() @Type(() => Number) @IsInt() @Min(1) @Max(500)
  limit?: number;
}

const view = (row: AuditLog) => ({
  _id: row.id,
  orgId: row.orgId,
  actorId: row.actorId ?? '',
  actorName: row.actorName,
  actorRole: row.actorRole,
  action: row.action,
  entityType: row.entityType,
  ...(row.entityId ? { entityId: row.entityId } : {}),
  summary: row.summary,
  ...(row.before ? { before: row.before } : {}),
  ...(row.after ? { after: row.after } : {}),
  ip: row.ip,
  createdAt: row.createdAt.toISOString(),
});

/** A date without a time means the whole day (UTC). */
const bound = (value: string, end: boolean) => new Date(value.length === 10 ? `${value}T${end ? '23:59:59.999' : '00:00:00.000'}Z` : value);

/**
 * Reading the audit log (task 6.5). An organisation sees its own records. The platform sees only the
 * support view, and the database enforces that limit (docs/14, section 3).
 */
@Injectable()
export class AuditEventsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(context: DbContext, query: AuditQueryDto) {
    const orgId = context.scope === 'tenant' ? context.orgId : query.orgId;
    const where: Prisma.AuditLogWhereInput = {
      ...(orgId ? { orgId } : {}),
      ...(query.entityType ? { entityType: query.entityType } : {}),
      ...(query.entityId ? { entityId: query.entityId } : {}),
      ...(query.actorId ? { actorId: query.actorId } : {}),
      ...(query.action ? { action: query.action } : {}),
      ...(query.from || query.to
        ? { createdAt: { ...(query.from ? { gte: bound(query.from, false) } : {}), ...(query.to ? { lte: bound(query.to, true) } : {}) } }
        : {}),
      ...(query.search
        ? {
            OR: [
              { summary: { contains: query.search, mode: 'insensitive' } },
              { actorName: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const limit = query.limit ?? 25;
    return runInContext(this.prisma, context, async (tx) => {
      const total = await tx.auditLog.count({ where });
      const { meta } = paginate(new Array<null>(total), query.page ?? 1, limit);
      const rows = await tx.auditLog.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (meta.page - 1) * limit,
        take: limit,
      });
      return { items: rows.map(view), meta };
    });
  }
}

@Controller('audit-events')
export class AuditEventsController {
  constructor(private readonly events: AuditEventsService) {}

  @Get()
  @Roles('platform_admin', 'org_admin')
  async list(@CurrentAuth() auth: AuthContext, @Query() query: AuditQueryDto) {
    const { items, meta } = await this.events.list(dbContextFor(auth.orgId), query);
    return new ApiResult(items, 'OK', meta);
  }
}

@Module({
  controllers: [AuditEventsController],
  providers: [AuditEventsService],
})
export class AuditEventsModule {}
