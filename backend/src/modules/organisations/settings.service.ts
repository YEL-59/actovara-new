import { Injectable } from '@nestjs/common';
import { DbContext, runInContext } from '../../database/db-context';
import { PrismaService } from '../../database/prisma.service';
import type { Prisma } from '../../generated/prisma/client';
import { AuditService, changes, Performer } from '../audit/audit.service';
import { organisationView } from '../auth/views';
import type { UpdateNotificationSettingsDto, UpdateOrganisationDto } from './settings.dto';

type Tenant = Extract<DbContext, { scope: 'tenant' }>;
type View = ReturnType<typeof organisationView>;

/** The organisation's own profile and reminder settings. Seat limit and status belong to the platform (7.6). */
@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async organisation(tenant: Tenant) {
    return organisationView(await this.run(tenant, (tx) => tx.organisation.findUniqueOrThrow({ where: { id: tenant.orgId } })));
  }

  async updateOrganisation(tenant: Tenant, input: UpdateOrganisationDto, by: Performer) {
    const { address, ...fields } = input;
    const data: Prisma.OrganisationUpdateInput = {
      ...fields,
      // An address is always replaced as a whole, so an omitted second line is cleared.
      ...(address
        ? { addressLine1: address.line1, addressLine2: address.line2 || null, city: address.city, postcode: address.postcode.toUpperCase() }
        : {}),
    };
    return this.save(tenant, data, by, 'Updated the organisation profile', ({ name, legalName, email, phone, address, settings }) => ({
      name, legalName, email, phone, address, timezone: settings.timezone,
    }));
  }

  async notificationSettings(tenant: Tenant) {
    return (await this.organisation(tenant)).settings;
  }

  async updateNotificationSettings(tenant: Tenant, input: UpdateNotificationSettingsDto, by: Performer) {
    const data: Prisma.OrganisationUpdateInput = {
      ...input,
      ...(input.reminderThresholds ? { reminderThresholds: [...new Set(input.reminderThresholds)].sort((a, b) => b - a) } : {}),
      ...(input.reminderRecipients ? { reminderRecipients: [...new Set(input.reminderRecipients.map((e) => e.trim().toLowerCase()))] } : {}),
    };
    return (await this.save(tenant, data, by, 'Updated reminder settings', (view) => view.settings)).settings;
  }

  /** Saves and records what changed. Saving the same values again records nothing. */
  private save(tenant: Tenant, data: Prisma.OrganisationUpdateInput, by: Performer, summary: string, audited: (view: View) => object) {
    return this.run(tenant, async (tx) => {
      const where = { id: tenant.orgId };
      const before = organisationView(await tx.organisation.findUniqueOrThrow({ where }));
      const after = organisationView(await tx.organisation.update({ where, data }));
      const changed = changes({ ...audited(before) }, { ...audited(after) });
      if (changed) await this.audit.recordBy(tx, by, { action: 'update', entityType: 'organisation', entityId: tenant.orgId, summary, ...changed });
      return after;
    });
  }

  private run<T>(tenant: Tenant, work: (tx: Prisma.TransactionClient) => Promise<T>) {
    return runInContext(this.prisma, tenant, work);
  }
}
