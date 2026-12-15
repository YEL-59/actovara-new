import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { BackgroundTasks } from '../../common/background';
import { DbContext, runInContext } from '../../database/db-context';
import { PrismaService } from '../../database/prisma.service';
import { Organisation, Prisma } from '../../generated/prisma/client';
import { AuditService, changes, Performer } from '../audit/audit.service';
import { AccountService } from '../auth/account.service';
import { organisationView, userView } from '../auth/views';
import { DEFAULT_PREFS } from '../notifications/preferences';
import type { CreateOrganisationDto, OrganisationQueryDto, UpdateTenantDto } from './admin.dto';

const PLATFORM: DbContext = { scope: 'platform' };
const DEFAULT_SEATS = 15;
const DEFAULT_DUE_SOON_DAYS = 60;
const EMAIL_TAKEN = 'A user with that email already exists.';

interface Counts {
  org_id: string;
  active_users: number;
  property_count: number;
}

function emailTaken(): never {
  throw new BadRequestException({ message: EMAIL_TAKEN, errorSources: [{ path: 'adminEmail', message: EMAIL_TAKEN }] });
}

/**
 * The platform console (task 7.6): organisations, their seats and whether they may sign in. It sees
 * counts only; the database does not let this scope read customer property data.
 */
@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly accounts: AccountService,
    private readonly background: BackgroundTasks,
  ) {}

  list(query: OrganisationQueryDto) {
    const search = query.search?.toLowerCase();
    return runInContext(this.prisma, PLATFORM, async (tx) => {
      const rows = await tx.organisation.findMany({ where: { status: query.status }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }] });
      const found = rows.filter(
        (o) => !search || [o.name, o.legalName, o.email, o.city, o.postcode].some((v) => v?.toLowerCase().includes(search)),
      );
      return this.views(tx, found);
    });
  }

  async create(input: CreateOrganisationDto, by: Performer) {
    const adminEmail = input.adminEmail.toLowerCase();
    const result = await runInContext(this.prisma, PLATFORM, async (tx) => {
      const taken = await tx.user.findFirst({ where: { email: { equals: adminEmail, mode: 'insensitive' } }, select: { id: true } });
      if (taken) emailTaken();

      const org = await tx.organisation.create({
        data: {
          name: input.name,
          legalName: input.legalName || input.name,
          email: input.email.toLowerCase(),
          phone: input.phone || null,
          addressLine1: input.address.line1,
          addressLine2: input.address.line2 || null,
          city: input.address.city,
          postcode: input.address.postcode.toUpperCase(),
          dueSoonDays: DEFAULT_DUE_SOON_DAYS,
          seatLimit: input.seatLimit ?? DEFAULT_SEATS,
        },
      });
      const admin = await tx.user
        .create({
          data: { orgId: org.id, name: input.adminName, email: adminEmail, role: 'org_admin', status: 'invited', notificationPrefs: { ...DEFAULT_PREFS } },
        })
        .catch((error: unknown) => {
          if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') emailTaken();
          throw error;
        });
      const email = await this.accounts.invite(tx, admin, org.name);
      await this.record(tx, org.id, by, {
        action: 'create',
        summary: `Created ${org.name} and invited ${admin.name} as Org Admin`,
        after: { name: org.name, seatLimit: org.seatLimit, status: org.status },
      });
      const [view] = await this.views(tx, [org]);
      return { organisation: view, adminUser: userView(admin), email };
    });

    this.background.run('invite', () => this.accounts.send(result.email));
    return { organisation: result.organisation, adminUser: result.adminUser, inviteSent: true };
  }

  update(id: string, input: UpdateTenantDto, by: Performer) {
    if (input.status === undefined && input.seatLimit === undefined) {
      throw new BadRequestException('Send a status or a seat limit.');
    }
    return runInContext(this.prisma, PLATFORM, async (tx) => {
      // The same row lock as team changes, so a seat cannot be taken while the limit is lowered.
      await tx.$queryRaw`SELECT 1 AS locked FROM organisations WHERE id = ${id}::uuid FOR UPDATE`;
      const before = await tx.organisation.findUnique({ where: { id } });
      if (!before) throw new NotFoundException('Organisation not found');

      if (input.seatLimit !== undefined) {
        const used = await tx.user.count({ where: { orgId: id, status: { not: 'deactivated' } } });
        if (input.seatLimit < used) {
          throw new ConflictException(`${used} seats are in use. The limit cannot be lower than that.`);
        }
      }
      const after = await tx.organisation.update({ where: { id }, data: { status: input.status, seatLimit: input.seatLimit } });
      const difference = changes({ status: before.status, seatLimit: before.seatLimit }, { status: after.status, seatLimit: after.seatLimit });
      if (difference) {
        // Everyone is signed out at once. Public links check the status each time they are opened.
        if (before.status !== after.status && after.status === 'suspended') {
          await tx.session.updateMany({ where: { orgId: id, revokedAt: null }, data: { revokedAt: new Date() } });
        }
        const what =
          before.status === after.status
            ? `Changed the seat limit of ${after.name}`
            : `${after.status === 'suspended' ? 'Suspended' : 'Reactivated'} ${after.name}`;
        await this.record(tx, id, by, { action: 'update', summary: what, ...difference });
      }
      return organisationView(after);
    });
  }

  /** Filed under the organisation concerned, so that its own admins can see what the platform did. */
  private async record(
    tx: Prisma.TransactionClient,
    orgId: string,
    by: Performer,
    entry: { action: 'create' | 'update'; summary: string; before?: Record<string, unknown>; after?: Record<string, unknown> },
  ): Promise<void> {
    const actor = await tx.user.findUniqueOrThrow({ where: { id: by.userId }, select: { name: true, role: true } });
    await this.audit.record(tx, {
      ...entry,
      orgId,
      actor: { id: by.userId, name: actor.name, role: actor.role },
      entityType: 'organisation',
      entityId: orgId,
      request: by.request,
    });
  }

  private async views(tx: Prisma.TransactionClient, rows: Organisation[]) {
    if (!rows.length) return [];
    const counts = await tx.$queryRaw<Counts[]>`SELECT * FROM platform_org_counts()`;
    const byOrg = new Map(counts.map((c) => [c.org_id, c]));
    const admins = await tx.user.findMany({
      where: { orgId: { in: rows.map((o) => o.id) }, role: 'org_admin', status: { not: 'deactivated' } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { orgId: true, email: true },
    });
    return rows.map((org) => ({
      ...organisationView(org),
      activeUsers: byOrg.get(org.id)?.active_users ?? 0,
      propertyCount: byOrg.get(org.id)?.property_count ?? 0,
      adminEmail: admins.find((a) => a.orgId === org.id)?.email ?? org.email,
    }));
  }
}
