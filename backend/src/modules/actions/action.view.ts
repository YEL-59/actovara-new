import type { Action, ActionAttachment, ActionLink, ActionUpdate, Evidence, Prisma, StoredFile } from '../../generated/prisma/client';
import { day } from '../certificates/certificate.view';
import { fileSummary } from '../files/files.service';
import { isActionOverdue } from '../status/status.engine';

export const WITH_ATTACHMENTS = { attachments: { include: { file: true }, orderBy: { createdAt: 'asc' } } } as const;

export type ActionWithAttachments = Action & { attachments: (ActionAttachment & { file: StoredFile })[] };

export function attachmentView(row: ActionAttachment & { file: StoredFile }) {
  return {
    _id: row.id,
    file: fileSummary(row.file),
    ...(row.description ? { description: row.description } : {}),
    uploadedBy: { _id: row.uploadedById, name: row.uploadedByName },
    createdAt: row.createdAt.toISOString(),
  };
}

export function actionRecord(row: ActionWithAttachments, timezone: string) {
  const completedBy = row.completedById ?? row.completedByLinkId;
  return {
    _id: row.id,
    reference: row.reference,
    propertyId: row.propertyId,
    ...(row.certificateId ? { certificateId: row.certificateId } : {}),
    title: row.title,
    ...(row.description ? { description: row.description } : {}),
    source: row.source,
    ...(row.sourceRef ? { sourceRef: row.sourceRef } : {}),
    priority: row.priority,
    ownerId: row.ownerId,
    dueDate: day(row.dueDate),
    status: row.status,
    isOverdue: isActionOverdue({ status: row.status, dueDate: row.dueDate }, timezone),
    evidenceRequired: row.evidenceRequired,
    ...(row.completionMethod && completedBy && row.completedAt
      ? {
          completion: {
            method: row.completionMethod,
            note: row.completionNote ?? '',
            completedBy,
            completedAt: row.completedAt.toISOString(),
            ...(row.externalContact ? { externalContact: row.externalContact } : {}),
          },
        }
      : {}),
    attachments: row.attachments.map(attachmentView),
    ...(row.verifiedById && row.verifiedAt
      ? { closure: { verifiedBy: row.verifiedById, verifiedAt: row.verifiedAt.toISOString(), summary: row.closureSummary ?? '' } }
      : {}),
    reopenCount: row.reopenCount,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export type ActionRecord = ReturnType<typeof actionRecord>;

export function updateView(row: ActionUpdate) {
  return {
    _id: row.id,
    actionId: row.actionId,
    author: { _id: (row.authorUserId ?? row.authorLinkId)!, name: row.authorName },
    type: row.type,
    ...(row.body ? { body: row.body } : {}),
    ...(row.completionMethod ? { completionMethod: row.completionMethod } : {}),
    ...(row.external ? { external: true } : {}),
    ...(row.fromStatus ? { fromStatus: row.fromStatus } : {}),
    ...(row.toStatus ? { toStatus: row.toStatus } : {}),
    createdAt: row.createdAt.toISOString(),
  };
}

export function evidenceView(row: Evidence & { file: StoredFile }) {
  return {
    _id: row.id,
    actionId: row.actionId,
    file: fileSummary(row.file),
    description: row.description,
    status: row.status,
    uploadedBy: { _id: (row.uploadedById ?? row.uploadedByLinkId)!, name: row.uploadedByName },
    ...(row.external ? { external: true } : {}),
    ...(row.reviewedById ? { reviewedBy: { _id: row.reviewedById, name: row.reviewedByName ?? '' } } : {}),
    ...(row.reviewedAt ? { reviewedAt: row.reviewedAt.toISOString() } : {}),
    createdAt: row.createdAt.toISOString(),
  };
}

export function linkView(row: ActionLink) {
  return {
    _id: row.id,
    actionId: row.actionId,
    contact: {
      name: row.contactName,
      email: row.contactEmail,
      role: row.contactRole,
      ...(row.contactCompany ? { company: row.contactCompany } : {}),
    },
    ...(row.message ? { message: row.message } : {}),
    allowEvidence: row.allowEvidence,
    tokenHint: row.tokenHint,
    expiresAt: row.expiresAt.toISOString(),
    createdBy: { _id: row.createdById, name: row.createdByName },
    createdAt: row.createdAt.toISOString(),
    emailStatus: row.emailStatus,
    ...(row.revokedAt ? { revokedAt: row.revokedAt.toISOString() } : {}),
    ...(row.revokedById ? { revokedBy: { _id: row.revokedById, name: row.revokedByName ?? '' } } : {}),
    accessCount: row.accessCount,
    ...(row.lastAccessedAt ? { lastAccessedAt: row.lastAccessedAt.toISOString() } : {}),
  };
}

let lastStamp = 0;

/** Timeline order must survive several entries in one transaction, where the database clock stands still. */
export function timelineStamp(): Date {
  lastStamp = Math.max(Date.now(), lastStamp + 1);
  return new Date(lastStamp);
}

export type TimelineEntry = Omit<Prisma.ActionUpdateUncheckedCreateInput, 'createdAt' | 'id'>;

export async function addTimeline(tx: Prisma.TransactionClient, entry: TimelineEntry): Promise<ActionUpdate> {
  const createdAt = timelineStamp();
  const row = await tx.actionUpdate.create({ data: { ...entry, createdAt } });
  await tx.action.update({ where: { id: entry.actionId }, data: { updatedAt: createdAt } });
  return row;
}
