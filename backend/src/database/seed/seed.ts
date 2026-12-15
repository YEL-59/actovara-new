/**
 * Creates what is missing and never changes or deletes what exists, so it is safe to run again.
 * It runs as the application user, inside Row-Level Security.
 */
import { hashPassword } from '../../common/password';
import type { PrismaClient, PropertyType } from '../../generated/prisma/client';
import { runInContext } from '../db-context';
import { CatalogueType, GLOBAL_TYPES } from './catalogue';
import { DEMO_ORG, DEMO_ORG_TYPES, DEMO_PROPERTIES, DEMO_USERS, DemoUser } from './demo';

const NOTIFICATION_PREFS = { thresholds: [90, 60, 30, 14, 7], overdueActions: true, unsubscribed: false };

export async function seedCatalogue(client: PrismaClient): Promise<number> {
  return runInContext(client, { scope: 'platform' }, async (tx) => {
    let created = 0;
    for (const [index, entry] of GLOBAL_TYPES.entries()) {
      if (await tx.complianceType.findFirst({ where: { orgId: null, code: entry.code }, select: { id: true } })) continue;
      const row = await tx.complianceType.create({ data: typeData(entry, index + 1, null) });
      await tx.legislationRef.create({ data: legislation(row.id, null, entry.legislation, 'Actovara Support') });
      created += 1;
    }
    return created;
  });
}

function typeData(entry: CatalogueType, sortOrder: number, orgId: string | null) {
  return {
    orgId,
    name: entry.name,
    code: entry.code,
    category: entry.category,
    applicableTo: entry.applicableTo as string[],
    defaultRenewalMonths: entry.months,
    storeOnly: entry.storeOnly,
    affectsRag: orgId === null,
    sortOrder,
  };
}

const legislation = (complianceTypeId: string, orgId: string | null, text: string, editedBy: string) =>
  ({ complianceTypeId, orgId, version: 1, text, effectiveFrom: new Date(), editedBy });

export async function seedDemo(client: PrismaClient, password: string | null): Promise<void> {
  const passwordHash = password ? await hashPassword(password) : null;
  const userData = (user: DemoUser, orgId: string | null) => ({
    orgId,
    name: user.name,
    email: user.email,
    role: user.role,
    jobTitle: user.jobTitle,
    status: 'active' as const,
    passwordHash,
    notificationPrefs: NOTIFICATION_PREFS,
  });

  await runInContext(client, { scope: 'platform' }, async (tx) => {
    if (!(await tx.organisation.findUnique({ where: { id: DEMO_ORG.id }, select: { id: true } }))) {
      await tx.organisation.create({ data: DEMO_ORG });
    }
    for (const user of DEMO_USERS) {
      if (await tx.user.findFirst({ where: { email: user.email }, select: { id: true } })) continue;
      await tx.user.create({ data: userData(user, user.role === 'platform_admin' ? null : DEMO_ORG.id) });
    }
  });

  await runInContext(client, { scope: 'tenant', orgId: DEMO_ORG.id }, async (tx) => {
    const orgId = DEMO_ORG.id;

    for (const [index, entry] of DEMO_ORG_TYPES.entries()) {
      if (await tx.complianceType.findFirst({ where: { orgId, code: entry.code }, select: { id: true } })) continue;
      const row = await tx.complianceType.create({
        data: typeData({ ...entry, months: null, legislation: '' }, GLOBAL_TYPES.length + index + 1, orgId),
      });
      if (entry.legislation) await tx.legislationRef.create({ data: legislation(row.id, orgId, entry.legislation, 'Hannah Clarke') });
    }

    const managers = new Map<string, string>();
    for (const user of DEMO_USERS.filter((u) => u.role === 'manager')) {
      const row = await tx.user.findFirstOrThrow({ where: { email: user.email }, select: { id: true } });
      managers.set(user.key, row.id);
    }

    const types = await tx.complianceType.findMany({ where: { active: true }, select: { id: true, code: true, applicableTo: true } });

    for (const demo of DEMO_PROPERTIES) {
      const { slug, manager, contact, notApplicable, ...fields } = demo;
      const property =
        (await tx.property.findFirst({ where: { orgId, reference: demo.reference }, select: { id: true, type: true } })) ??
        (await tx.property.create({
          data: { ...fields, orgId, managerId: managers.get(manager), contacts: [contact], coverPreset: `/images/properties/${slug}.svg` },
          select: { id: true, type: true },
        }));

      await tx.propertyRequirement.createMany({
        data: types
          .filter((t) => t.applicableTo.includes(property.type as PropertyType))
          .map((t) => {
            const reason = notApplicable?.[t.code];
            return { orgId, propertyId: property.id, complianceTypeId: t.id, applicability: reason ? ('not_applicable' as const) : ('applicable' as const), naReason: reason ?? null };
          }),
        skipDuplicates: true,
      });
    }

    // New property references continue after the demo ones.
    await tx.orgCounter.createMany({ data: [{ orgId, name: 'property', value: DEMO_PROPERTIES.length }], skipDuplicates: true });
  });
}
