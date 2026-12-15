import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  GoneException,
  HttpException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { endOfDay } from '../../common/local-time';
import { hashPassword, verifyPassword } from '../../common/password';
import type { Env } from '../../config/env';
import { DbContext, runInContext } from '../../database/db-context';
import { PrismaService } from '../../database/prisma.service';
import type { ShareLink, ShareOutcome } from '../../generated/prisma/client';
import { AuditService, Performer } from '../audit/audit.service';
import type { RequestInfo } from '../audit/request-info';
import { hashToken } from '../auth/session.service';
import { day } from '../certificates/certificate.view';
import { parseDay } from '../certificates/dates';
import { todayInTimezone } from '../status/status.engine';
import { StatusService } from '../status/status.service';

type TenantContext = Extract<DbContext, { scope: 'tenant' }>;

export const SHARE_MAX_DAYS = 365;
export const SHARE_MAX_BAD_PASSWORDS = 5;
export const SHARE_LOCK_WINDOW_MS = 15 * 60_000;

const UNKNOWN = 'This link is not valid. Check you copied the whole address.';
const WRONG = 'That password is not correct.';

function linkView(row: ShareLink) {
  return {
    _id: row.id,
    propertyId: row.propertyId,
    tokenHint: row.tokenHint,
    expiresAt: row.expiresAt.toISOString(),
    passwordProtected: !!row.passwordHash,
    createdBy: { _id: row.createdById, name: row.createdByName },
    createdAt: row.createdAt.toISOString(),
    ...(row.revokedAt ? { revokedAt: row.revokedAt.toISOString() } : {}),
    ...(row.revokedById ? { revokedBy: { _id: row.revokedById, name: row.revokedByName ?? '' } } : {}),
    accessCount: row.accessCount,
    ...(row.lastAccessedAt ? { lastAccessedAt: row.lastAccessedAt.toISOString() } : {}),
  };
}

const gone = (reason: 'expired' | 'revoked' | 'unavailable', message: string) =>
  new GoneException({ message, errorSources: [{ path: 'reason', message: reason }] });

/**
 * Landlord share links: one property, a minimal summary, with expiry, optional password, revocation and
 * an access log (docs/08, section 9; task 6.4).
 */
@Injectable()
export class SharingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly status: StatusService,
    private readonly audit: AuditService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async list(tenant: TenantContext, propertyId: string) {
    return runInContext(this.prisma, tenant, async (tx) => {
      if (!(await tx.property.findUnique({ where: { id: propertyId }, select: { id: true } }))) {
        throw new NotFoundException('Property not found');
      }
      const rows = await tx.shareLink.findMany({ where: { propertyId }, orderBy: { createdAt: 'desc' } });
      return rows.map(linkView);
    });
  }

  /** The full address is returned once only. */
  async create(tenant: TenantContext, propertyId: string, input: { expiresAt: string; password?: string }, by: Performer) {
    const token = randomBytes(32).toString('base64url');
    const passwordHash = input.password ? await hashPassword(input.password) : null;

    const link = await runInContext(this.prisma, tenant, async (tx) => {
      const property = await tx.property.findUnique({ where: { id: propertyId } });
      if (!property) throw new NotFoundException('Property not found');
      if (property.status === 'archived') throw new ConflictException('This property is archived. Restore it before making changes.');

      const { timezone } = await tx.organisation.findUniqueOrThrow({ where: { id: tenant.orgId }, select: { timezone: true } });
      const last = parseDay('expiresAt', input.expiresAt, timezone);
      const today = todayInTimezone(timezone);
      const days = Math.round((Date.parse(last) - Date.parse(today)) / 86_400_000);
      if (days < 0) this.invalid('expiresAt', 'Choose an expiry date in the future.');
      if (days > SHARE_MAX_DAYS) this.invalid('expiresAt', `Links can last up to ${SHARE_MAX_DAYS} days.`);

      const user = await tx.user.findUniqueOrThrow({ where: { id: by.userId }, select: { name: true } });
      const created = await tx.shareLink.create({
        data: {
          orgId: tenant.orgId,
          propertyId,
          tokenHash: hashToken(token),
          tokenHint: token.slice(-6),
          passwordHash,
          expiresAt: endOfDay(last, timezone),
          createdById: by.userId,
          createdByName: user.name,
        },
      });
      await this.audit.recordBy(tx, by, {
        action: 'share',
        entityType: 'share_link',
        entityId: created.id,
        summary: `Created a landlord share link for ${property.name}`,
        after: { propertyId, expiresAt: created.expiresAt.toISOString(), passwordProtected: !!passwordHash },
      });
      return created;
    });

    return { shareLink: linkView(link), url: new URL(`/share/${token}`, this.config.get('APP_URL', { infer: true })).toString() };
  }

  async revoke(tenant: TenantContext, id: string, by: Performer) {
    return runInContext(this.prisma, tenant, async (tx) => {
      const link = await tx.shareLink.findUnique({ where: { id }, include: { property: { select: { name: true } } } });
      if (!link) throw new NotFoundException('Share link not found');
      const user = await tx.user.findUniqueOrThrow({ where: { id: by.userId }, select: { name: true } });
      const { count } = await tx.shareLink.updateMany({
        where: { id, revokedAt: null },
        data: { revokedAt: new Date(), revokedById: by.userId, revokedByName: user.name },
      });
      if (!count) throw new ConflictException('This link is already revoked.');
      await this.audit.recordBy(tx, by, {
        action: 'revoke',
        entityType: 'share_link',
        entityId: id,
        summary: `Revoked a landlord share link for ${link.property.name}`,
      });
      return linkView(await tx.shareLink.findUniqueOrThrow({ where: { id } }));
    });
  }

  async accesses(tenant: TenantContext, id: string) {
    return runInContext(this.prisma, tenant, async (tx) => {
      if (!(await tx.shareLink.findUnique({ where: { id }, select: { id: true } }))) throw new NotFoundException('Share link not found');
      const rows = await tx.shareAccess.findMany({ where: { shareLinkId: id }, orderBy: [{ accessedAt: 'desc' }, { id: 'desc' }] });
      return rows.map((a) => ({
        _id: a.id,
        shareLinkId: a.shareLinkId,
        accessedAt: a.accessedAt.toISOString(),
        ip: a.ip,
        userAgent: a.userAgent,
        outcome: a.outcome,
      }));
    });
  }

  /** The public page. Failures are decided inside the transaction and thrown after it, so the log is kept. */
  async publicView(token: string, password: string | undefined, request: RequestInfo, userAgent: string) {
    const [found] = await this.prisma.$queryRaw<{ link_id: string; org_id: string }[]>`
      SELECT link_id, org_id FROM share_link_by_hash(${hashToken(token)})`;
    if (!found) throw new NotFoundException(UNKNOWN);
    const tenant = { scope: 'tenant' as const, orgId: found.org_id };

    const outcome = await runInContext(this.prisma, tenant, async (tx) => {
      // One attempt at a time per link, so parallel guesses cannot pass the limit.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${found.link_id}))`;
      const link = await tx.shareLink.findUnique({ where: { id: found.link_id }, include: { property: true } });
      const org = await tx.organisation.findUnique({ where: { id: found.org_id } });
      if (!link || !org) return { error: new NotFoundException(UNKNOWN) };

      const log = (result: ShareOutcome) =>
        tx.shareAccess.create({
          data: {
            orgId: tenant.orgId,
            shareLinkId: link.id,
            accessedAt: new Date(),
            ip: request.ip,
            userAgent: userAgent.slice(0, 300),
            outcome: result,
          },
        });

      if (link.revokedAt) {
        await log('revoked');
        return { error: gone('revoked', 'The property manager has withdrawn this link.') };
      }
      if (link.expiresAt.getTime() <= Date.now()) {
        await log('expired');
        return { error: gone('expired', 'This link has expired.') };
      }
      if (link.property.status === 'archived' || org.status === 'suspended') {
        return { error: gone('unavailable', 'This property is no longer shared.') };
      }
      if (link.passwordHash) {
        const recent = await tx.shareAccess.count({
          where: { shareLinkId: link.id, outcome: 'bad_password', accessedAt: { gt: new Date(Date.now() - SHARE_LOCK_WINDOW_MS) } },
        });
        if (recent >= SHARE_MAX_BAD_PASSWORDS) {
          return { error: new HttpException('Too many incorrect passwords. Try again in 15 minutes.', 429) };
        }
        if (!password) return { error: new UnauthorizedException('This link is password protected.') };
        if (!(await verifyPassword(link.passwordHash, password))) {
          await log('bad_password');
          return { error: new UnauthorizedException({ message: WRONG, errorSources: [{ path: 'password', message: WRONG }] }) };
        }
      }

      await log('granted');
      await tx.shareLink.update({ where: { id: link.id }, data: { accessCount: { increment: 1 }, lastAccessedAt: new Date() } });

      const property = link.property;
      const evaluated = (await this.status.snapshotForProperties(tx, tenant.orgId, [property.id])).byProperty.get(property.id);
      const requirements = await tx.propertyRequirement.findMany({
        where: { propertyId: property.id, applicability: 'applicable' },
        include: { complianceType: { select: { name: true } }, certificates: { where: { isCurrent: true }, select: { expiryDate: true } } },
        orderBy: [{ complianceType: { sortOrder: 'asc' } }, { complianceType: { name: 'asc' } }],
      });
      const actions = await tx.action.findMany({
        where: { propertyId: property.id, status: { not: 'closed' } },
        select: { title: true, dueDate: true },
        orderBy: { dueDate: 'asc' },
      });

      // The whole of what a landlord may see. Add a field here only on purpose.
      return {
        view: {
          organisationName: org.name,
          propertyName: property.name,
          locality: [property.city, property.postcode].filter(Boolean).join(', '),
          rag: evaluated?.ragStatus ?? ('green' as const),
          generatedAt: new Date().toISOString(),
          expiresAt: link.expiresAt.toISOString(),
          requirements: requirements.map((r) => {
            const expiry = r.certificates[0]?.expiryDate;
            return {
              complianceTypeName: r.complianceType.name,
              status: evaluated!.requirements.get(r.id)!.status,
              ...(expiry ? { expiryDate: day(expiry) } : {}),
            };
          }),
          openActions: actions.map((a) => ({ title: a.title, dueDate: day(a.dueDate) })),
        },
      };
    });

    if ('error' in outcome) throw outcome.error;
    return outcome.view;
  }

  private invalid(path: string, message: string): never {
    throw new BadRequestException({ message, errorSources: [{ path, message }] });
  }
}
