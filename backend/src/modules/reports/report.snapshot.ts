import type { Prisma } from '../../generated/prisma/client';
import { day } from '../certificates/certificate.view';
import { affectsRag } from '../status/status.engine';
import type { StatusService } from '../status/status.service';

/** Wording awaiting final legal sign-off (Q-011). Change the version when the text changes. */
export const DISCLAIMER_VERSION = 'v1';
export const DISCLAIMER_TEXT =
  'This compliance snapshot reflects records held in Actovara at the exact date and time of generation. ' +
  'It is an operational management summary and does not constitute formal legal, regulatory, or statutory sign-off. ' +
  'Final legal compliance remains the responsibility of the duty holder.';

const address = (parts: (string | null)[]) => parts.filter(Boolean).join(', ');

/**
 * Everything a report says, copied out of the records at one moment. Later changes never reach a report
 * already made. Certificates and evidence are listed by name and reference, never copied.
 */
export async function buildSnapshot(tx: Prisma.TransactionClient, status: StatusService, orgId: string, propertyId: string) {
  const org = await tx.organisation.findUniqueOrThrow({ where: { id: orgId } });
  const property = await tx.property.findUniqueOrThrow({ where: { id: propertyId }, include: { manager: { select: { name: true } } } });
  const requirements = await tx.propertyRequirement.findMany({
    where: { propertyId },
    include: { complianceType: true, certificates: { where: { isCurrent: true }, include: { file: { select: { name: true } } } } },
    orderBy: [{ complianceType: { sortOrder: 'asc' } }, { complianceType: { name: 'asc' } }],
  });
  const actions = await tx.action.findMany({
    where: { propertyId },
    include: { owner: { select: { name: true } }, evidence: { include: { file: { select: { name: true } } }, orderBy: { createdAt: 'asc' } } },
    orderBy: { reference: 'asc' },
  });
  const userIds = [...new Set(actions.flatMap((a) => [a.completedById, a.verifiedById]).filter((v): v is string => !!v))];
  const users = userIds.length ? await tx.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } }) : [];
  const userName = new Map(users.map((u) => [u.id, u.name]));
  const evaluated = (await status.snapshotForProperties(tx, orgId, [propertyId])).byProperty.get(propertyId);

  const rows = requirements.map((r) => {
    const current = r.certificates[0];
    return {
      _id: r.id,
      complianceTypeName: r.complianceType.name,
      category: r.complianceType.category,
      status: evaluated!.requirements.get(r.id)!.status,
      isApplicable: r.applicability === 'applicable',
      ...(r.naReason ? { naReason: r.naReason } : {}),
      affectsRag: affectsRag(r.complianceType),
      ...(current?.expiryDate ? { expiryDate: day(current.expiryDate) } : {}),
      ...(current?.file ? { currentCertificateName: current.file.name } : {}),
      ...(current ? { currentCertificateVersion: current.version } : {}),
    };
  });
  const count = (s: string) => rows.filter((r) => r.status === s && r.affectsRag).length;

  const data = {
    organisation: {
      name: org.name,
      address: address([org.addressLine1, org.addressLine2, org.city, org.postcode]),
      primaryContactEmail: org.email,
    },
    property: {
      _id: property.id,
      name: property.name,
      reference: property.reference,
      address: address([property.addressLine1, property.addressLine2, property.city, property.postcode]),
      postcode: property.postcode,
      propertyType: property.type,
      managerName: property.manager?.name ?? 'Unassigned',
    },
    counts: {
      valid: count('valid'),
      dueSoon: count('due_soon'),
      overdue: count('overdue'),
      missing: count('missing'),
      notApplicable: count('not_applicable'),
      storeOnly: count('store_only'),
      openActions: actions.filter((a) => a.status !== 'closed').length,
      closedActions: actions.filter((a) => a.status === 'closed').length,
    },
    requirements: rows,
    certificates: requirements.flatMap((r) =>
      r.certificates.map((c) => ({
        _id: c.id,
        complianceTypeName: r.complianceType.name,
        fileName: c.file?.name ?? 'No file',
        version: c.version,
        issueDate: day(c.issueDate),
        ...(c.expiryDate ? { expiryDate: day(c.expiryDate) } : {}),
        uploadedByName: c.uploadedByName,
      })),
    ),
    actions: actions.map((a) => {
      const completedByName = a.externalContact ?? (a.completedById ? userName.get(a.completedById) : undefined);
      return {
        _id: a.id,
        reference: a.reference,
        title: a.title,
        priority: a.priority,
        status: a.status,
        dueDate: day(a.dueDate),
        ownerName: a.owner.name,
        evidenceRefs: a.evidence.map((e) => `${e.file.name} (${e.status})`),
        ...(a.completionMethod ? { completionMethod: a.completionMethod } : {}),
        ...(a.completionNote ? { completionNote: a.completionNote } : {}),
        ...(completedByName ? { completedByName } : {}),
        ...(a.completedAt ? { completedAt: a.completedAt.toISOString() } : {}),
        ...(a.closureSummary ? { closureSummary: a.closureSummary } : {}),
        ...(a.verifiedAt ? { closedAt: a.verifiedAt.toISOString() } : {}),
        ...(a.verifiedById ? { verifiedByName: userName.get(a.verifiedById) ?? 'Org Admin' } : {}),
      };
    }),
    disclaimerText: DISCLAIMER_TEXT,
  };

  return {
    data,
    timezone: org.timezone,
    summary: {
      rag: evaluated?.ragStatus ?? ('green' as const),
      requirements: rows.length,
      overdue: data.counts.overdue,
      dueSoon: data.counts.dueSoon,
      missing: data.counts.missing,
      openActions: data.counts.openActions,
    },
  };
}

export type Snapshot = Awaited<ReturnType<typeof buildSnapshot>>;
