import { Injectable } from '@nestjs/common';
import { DbContext, runInContext } from '../../database/db-context';
import { PrismaService } from '../../database/prisma.service';
import type { Prisma } from '../../generated/prisma/client';
import { organisationView } from '../auth/views';
import type { UpdateNotificationSettingsDto, UpdateOrganisationDto } from './settings.dto';

type Tenant = Extract<DbContext, { scope: 'tenant' }>;

/** The organisation's own profile and reminder settings. Seat limit and status belong to the platform (7.6). */
@Injectable()
export class SettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async organisation(tenant: Tenant) {
    return organisationView(await this.run(tenant, (tx) => tx.organisation.findUniqueOrThrow({ where: { id: tenant.orgId } })));
  }

  async updateOrganisation(tenant: Tenant, input: UpdateOrganisationDto) {
    const { address, ...fields } = input;
    const data: Prisma.OrganisationUpdateInput = {
      ...fields,
      // An address is always replaced as a whole, so an omitted second line is cleared.
      ...(address
        ? { addressLine1: address.line1, addressLine2: address.line2 || null, city: address.city, postcode: address.postcode.toUpperCase() }
        : {}),
    };
    return organisationView(await this.run(tenant, (tx) => tx.organisation.update({ where: { id: tenant.orgId }, data })));
  }

  async notificationSettings(tenant: Tenant) {
    return (await this.organisation(tenant)).settings;
  }

  async updateNotificationSettings(tenant: Tenant, input: UpdateNotificationSettingsDto) {
    const data: Prisma.OrganisationUpdateInput = {
      ...input,
      ...(input.reminderThresholds ? { reminderThresholds: [...new Set(input.reminderThresholds)].sort((a, b) => b - a) } : {}),
      ...(input.reminderRecipients ? { reminderRecipients: [...new Set(input.reminderRecipients.map((e) => e.trim().toLowerCase()))] } : {}),
    };
    return organisationView(await this.run(tenant, (tx) => tx.organisation.update({ where: { id: tenant.orgId }, data }))).settings;
  }

  private run<T>(tenant: Tenant, work: (tx: Prisma.TransactionClient) => Promise<T>) {
    return runInContext(this.prisma, tenant, work);
  }
}
