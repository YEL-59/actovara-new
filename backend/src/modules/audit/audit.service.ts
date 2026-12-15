import { Injectable } from '@nestjs/common';
import type { ActorRole, AuditEntity, AuditVerb, Prisma } from '../../generated/prisma/client';
import type { RequestInfo } from './request-info';

export interface AuditActor {
  /** User id, or the action-link id for an external contact. Absent for the system and unknown visitors. */
  id?: string;
  name: string;
  role: ActorRole;
}

export interface AuditEntry {
  /** `null` only for events that belong to no organisation (platform level). */
  orgId: string | null;
  actor: AuditActor;
  action: AuditVerb;
  entityType: AuditEntity;
  entityId?: string;
  summary: string;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
  request: RequestInfo;
}

const SECRET_KEY = /password|secret|token(?!hint)/i;

/** Who did something, and from where. */
export interface Performer {
  userId: string;
  request: RequestInfo;
}

/** The fields that differ, or null when nothing changed. */
export function changes(before: Record<string, unknown>, after: Record<string, unknown>) {
  const keys = Object.keys(after).filter((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]));
  if (!keys.length) return null;
  const pick = (source: Record<string, unknown>) => Object.fromEntries(keys.map((key) => [key, source[key] ?? null]));
  return { before: pick(before), after: pick(after) };
}

/** Plain JSON copy with secrets removed, at any depth. */
export function auditSnapshot(value: Record<string, unknown>): Prisma.InputJsonObject {
  return JSON.parse(JSON.stringify(value, (key, v) => (SECRET_KEY.test(key) ? '[redacted]' : v)));
}

/**
 * The only writer of the audit log. Pass the transaction that makes the change, so the change and its
 * record are saved together or not at all. The database sets the time and refuses later edits.
 */
@Injectable()
export class AuditService {
  /** Records something a known user did. Their name, role and organisation are read in the same transaction. */
  async recordBy(tx: Prisma.TransactionClient, by: Performer, entry: Omit<AuditEntry, 'actor' | 'request' | 'orgId'>): Promise<void> {
    const user = await tx.user.findUniqueOrThrow({ where: { id: by.userId }, select: { name: true, role: true, orgId: true } });
    await this.record(tx, { ...entry, orgId: user.orgId, actor: { id: by.userId, name: user.name, role: user.role }, request: by.request });
  }

  async record(tx: Prisma.TransactionClient, entry: AuditEntry): Promise<void> {
    // createMany reads nothing back: a writer is not always allowed to see the record (platform scope).
    await tx.auditLog.createMany({
      data: [
        {
          orgId: entry.orgId,
          actorId: entry.actor.id ?? null,
          actorName: entry.actor.name,
          actorRole: entry.actor.role,
          action: entry.action,
          entityType: entry.entityType,
          entityId: entry.entityId ?? null,
          summary: entry.summary,
          before: entry.before ? auditSnapshot(entry.before) : undefined,
          after: entry.after ? auditSnapshot(entry.after) : undefined,
          ip: entry.request.ip,
          requestId: entry.request.requestId,
        },
      ],
    });
  }
}
