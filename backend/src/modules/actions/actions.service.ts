import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { paginate } from '../../common/api-result';
import { DbContext, runInContext } from '../../database/db-context';
import { PrismaService } from '../../database/prisma.service';
import type { ActionStatus, ActionUpdateType, CompletionMethod, Prisma, Priority, StoredFile } from '../../generated/prisma/client';
import { AuditService, changes, Performer } from '../audit/audit.service';
import { day } from '../certificates/certificate.view';
import { parseDay } from '../certificates/dates';
import { FilesService, SignedFileUrl } from '../files/files.service';
import type { UploadedFile } from '../files/upload';
import { Notifier, PendingNotification } from '../notifications/notifier';
import { ActionListQueryDto, CompletionDto, CreateActionDto, ProgressUpdateDto, ReopenDto, UpdateActionDto, VerifyDto } from './action.dto';
import { actionRecord, ActionRecord, ActionWithAttachments, addTimeline, attachmentView, evidenceView, updateView, WITH_ATTACHMENTS } from './action.view';

type TenantContext = Extract<DbContext, { scope: 'tenant' }>;

const JOINED = { ...WITH_ATTACHMENTS, property: { select: { name: true, status: true } }, owner: { select: { name: true } } } as const;
type JoinedAction = Prisma.ActionGetPayload<{ include: typeof JOINED }>;

export type ActionView = ActionRecord & { propertyName: string; ownerName: string; verifiedByName?: string; completedByName?: string };

interface Actor {
  id: string;
  name: string;
  role: string;
}

const PRIORITY_ORDER: Record<Priority, number> = { urgent: 0, high: 1, medium: 2, low: 3 };
const completionLabel: Record<CompletionMethod, string> = { evidence: 'with evidence', confirmation: 'by written confirmation' };
const ARCHIVED = 'This property is archived. Restore it before making changes.';
const CLOSED = 'This action is closed.';

function invalid(path: string, message: string): never {
  throw new BadRequestException({ message, errorSources: [{ path, message }] });
}

/**
 * Corrective actions: `open → in_progress → awaiting_verification → closed`. Every change writes a timeline
 * entry and an audit record, and only an Org Admin verifies, closes, reopens or waives evidence
 * (docs/08, section 7; tasks 5.1 to 5.3).
 */
@Injectable()
export class ActionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly files: FilesService,
    private readonly audit: AuditService,
    private readonly notifier: Notifier,
  ) {}

  async list(tenant: TenantContext, query: ActionListQueryDto) {
    const search = query.search?.toLowerCase();
    const views = await runInContext(this.prisma, tenant, async (tx) => {
      const rows = await tx.action.findMany({
        where: {
          orgId: tenant.orgId,
          ...(query.propertyId ? { propertyId: query.propertyId } : { property: { status: 'active' } }),
          ...(query.status ? { status: query.status === 'not_closed' ? { not: 'closed' } : query.status } : {}),
          ...(query.priority ? { priority: query.priority } : {}),
          ...(query.ownerId ? { ownerId: query.ownerId } : {}),
        },
        include: JOINED,
      });
      return this.views(tx, tenant.orgId, rows);
    });

    const filtered = views.filter(
      (a) =>
        (query.overdue === undefined || a.isOverdue === (query.overdue === 'true')) &&
        (!search || [a.reference, a.title, a.propertyName, a.ownerName, a.sourceRef].some((v) => v?.toLowerCase().includes(search))),
    );
    filtered.sort((a, b) => {
      if (query.sort === 'priority') return PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority] || a.dueDate.localeCompare(b.dueDate);
      if (query.sort === 'created') return b.createdAt.localeCompare(a.createdAt);
      return a.dueDate.localeCompare(b.dueDate) || a.reference.localeCompare(b.reference);
    });
    return paginate(filtered, query.page ?? 1, query.limit ?? 25);
  }

  async get(tenant: TenantContext, id: string) {
    return runInContext(this.prisma, tenant, async (tx) => {
      const row = await this.findOrThrow(tx, id);
      const [action] = await this.views(tx, tenant.orgId, [row]);
      const updates = await tx.actionUpdate.findMany({ where: { actionId: id }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
      const evidence = await tx.evidence.findMany({ where: { actionId: id }, include: { file: true }, orderBy: { createdAt: 'asc' } });
      return { action, updates: updates.map(updateView), evidence: evidence.map(evidenceView) };
    });
  }

  async create(tenant: TenantContext, input: CreateActionDto, by: Performer) {
    let assignment: PendingNotification | null = null;
    const created = await runInContext(this.prisma, tenant, async (tx) => {
      const property = await tx.property.findUnique({ where: { id: input.propertyId } });
      if (!property) invalid('propertyId', 'Choose a property.');
      if (property.status === 'archived') throw new ConflictException(ARCHIVED);
      await this.assertOwner(tx, tenant.orgId, input.ownerId);

      let requirementId: string | null = null;
      if (input.certificateId) {
        const certificate = await tx.certificate.findUnique({ where: { id: input.certificateId } });
        if (!certificate || certificate.propertyId !== property.id) invalid('certificateId', 'Choose a certificate of this property.');
        requirementId = certificate.requirementId;
      }

      const timezone = await this.timezone(tx, tenant.orgId);
      const dueDate = parseDay('dueDate', input.dueDate, timezone);
      const counter = await tx.orgCounter.upsert({
        where: { orgId_name: { orgId: tenant.orgId, name: 'action' } },
        create: { orgId: tenant.orgId, name: 'action', value: 1 },
        update: { value: { increment: 1 } },
      });
      const actor = await this.actor(tx, by);

      const { id, reference } = await tx.action.create({
        data: {
          orgId: tenant.orgId,
          reference: `ACT-${String(counter.value).padStart(4, '0')}`,
          propertyId: property.id,
          certificateId: input.certificateId ?? null,
          requirementId,
          title: input.title,
          description: input.description || null,
          source: input.source,
          sourceRef: input.sourceRef || null,
          priority: input.priority,
          ownerId: input.ownerId,
          dueDate: new Date(dueDate),
          evidenceRequired: input.evidenceRequired ?? false,
        },
        select: { id: true, reference: true },
      });

      const how = input.evidenceRequired ? ' Evidence is required to close it.' : '';
      await this.log(tx, tenant.orgId, id, actor, 'created', {
        body: (input.sourceRef ? `Created from ${input.sourceRef}.` : 'Created manually.') + how,
      });
      const row = await this.findOrThrow(tx, id);
      await this.audit.recordBy(tx, by, {
        action: 'create',
        entityType: 'action',
        entityId: id,
        summary: `Created ${reference}: ${input.title}`,
        after: this.audited(row),
      });
      assignment = await this.notifier.queueAssignment(tx, tenant.orgId, id, by.userId);
      return actionRecord(row, timezone);
    });
    this.notifier.sendLater(tenant, assignment);
    return created;
  }

  async update(tenant: TenantContext, id: string, input: UpdateActionDto, by: Performer) {
    let assignment: PendingNotification | null = null;
    const updated = await this.change(tenant, id, by, async ({ tx, action, actor, timezone }) => {
      if (action.status === 'closed') throw new ConflictException('A closed action cannot be edited. Reopen it first.');
      const data: Prisma.ActionUncheckedUpdateInput = {};
      const notes: { type: ActionUpdateType; body: string }[] = [];
      const edited: string[] = [];

      if (input.evidenceRequired !== undefined && input.evidenceRequired !== action.evidenceRequired) {
        if (actor.role !== 'org_admin') throw new ForbiddenException('Only an Org Admin can change whether evidence is required.');
        data.evidenceRequired = input.evidenceRequired;
        notes.push({
          type: 'note',
          body: input.evidenceRequired
            ? 'Evidence is now required to close this action.'
            : 'This action can now be closed with evidence or a written confirmation.',
        });
      }
      if (input.dueDate !== undefined) {
        const dueDate = parseDay('dueDate', input.dueDate, timezone);
        if (dueDate !== day(action.dueDate)) {
          if (!input.dueDateReason) invalid('dueDateReason', 'Give a reason for changing the due date.');
          data.dueDate = new Date(dueDate);
          notes.push({ type: 'due_date_changed', body: input.dueDateReason });
        }
      }
      if (input.ownerId !== undefined && input.ownerId !== action.ownerId) {
        const name = await this.assertOwner(tx, tenant.orgId, input.ownerId);
        data.ownerId = input.ownerId;
        notes.push({ type: 'reassigned', body: `Reassigned to ${name}.` });
      }
      if (input.title !== undefined && input.title !== action.title) {
        data.title = input.title;
        edited.push('title');
      }
      if (input.description !== undefined && (input.description || null) !== action.description) {
        data.description = input.description || null;
        edited.push('description');
      }
      if (input.priority !== undefined && input.priority !== action.priority) {
        data.priority = input.priority;
        edited.push('priority');
      }
      if (edited.length) notes.push({ type: 'note', body: `Updated ${edited.join(', ')}.` });
      if (!notes.length) return null;

      await tx.action.update({ where: { id }, data });
      for (const note of notes) await this.log(tx, tenant.orgId, id, actor, note.type, { body: note.body });
      if (data.ownerId) assignment = await this.notifier.queueAssignment(tx, tenant.orgId, id, by.userId);
      return { verb: 'update', summary: `Updated ${action.reference}` };
    });
    this.notifier.sendLater(tenant, assignment);
    return updated;
  }

  /** A progress note; optionally moves an open action to in progress. */
  async addUpdate(tenant: TenantContext, id: string, input: ProgressUpdateDto, by: Performer) {
    return runInContext(this.prisma, tenant, async (tx) => {
      const action = await this.writable(tx, id);
      const actor = await this.actor(tx, by);
      const starts = input.status === 'in_progress' && action.status === 'open';
      if (starts) await tx.action.update({ where: { id }, data: { status: 'in_progress' } });
      const entry = await this.log(tx, tenant.orgId, id, actor, starts ? 'status_change' : 'note', {
        body: input.body,
        ...(starts ? { fromStatus: 'open', toStatus: 'in_progress' } : {}),
      });
      await this.audit.recordBy(tx, by, {
        action: 'update',
        entityType: 'action',
        entityId: id,
        summary: `Progress update on ${action.reference}`,
        ...(starts ? { before: { status: 'open' }, after: { status: 'in_progress' } } : {}),
      });
      return updateView(entry);
    });
  }

  /** Reference photos and documents. They are not completion evidence. */
  addAttachment(tenant: TenantContext, id: string, description: string | undefined, file: UploadedFile | undefined, by: Performer) {
    return this.withUpload(tenant, id, file, by, async ({ tx, action, actor, stored }) => {
      const created = await tx.actionAttachment.create({
        data: {
          orgId: tenant.orgId,
          actionId: id,
          fileId: stored.id,
          description: description ?? null,
          uploadedById: actor.id,
          uploadedByName: actor.name,
        },
        include: { file: true },
      });
      await this.log(tx, tenant.orgId, id, actor, 'attachment_added', {
        body: description ? `${stored.name}: ${description}` : stored.name,
      });
      return { result: attachmentView(created), summary: `Attachment added to ${action.reference}: ${stored.name}` };
    });
  }

  addEvidence(tenant: TenantContext, id: string, description: string, file: UploadedFile | undefined, by: Performer) {
    return this.withUpload(tenant, id, file, by, async ({ tx, action, actor, stored }) => {
      const created = await tx.evidence.create({
        data: {
          orgId: tenant.orgId,
          actionId: id,
          fileId: stored.id,
          description,
          uploadedById: actor.id,
          uploadedByName: actor.name,
        },
        include: { file: true },
      });
      await this.log(tx, tenant.orgId, id, actor, 'evidence_added', { body: description });
      return { result: evidenceView(created), summary: `Evidence added to ${action.reference}: ${stored.name}` };
    });
  }

  /** Signed link to an attachment or evidence file of this action, and no other file. */
  async fileUrl(tenant: TenantContext, id: string, fileId: string, by: Performer): Promise<SignedFileUrl> {
    return runInContext(this.prisma, tenant, async (tx) => {
      const action = await this.findOrThrow(tx, id);
      const file =
        action.attachments.find((a) => a.fileId === fileId)?.file ??
        (await tx.evidence.findFirst({ where: { actionId: id, fileId }, include: { file: true } }))?.file;
      if (!file) throw new NotFoundException('File not found');
      const signed = this.files.signDownload(tenant.orgId, file);
      await this.audit.recordBy(tx, by, {
        action: 'download',
        entityType: 'action',
        entityId: id,
        summary: `Downloaded ${file.name} from ${action.reference}`,
      });
      return signed;
    });
  }

  /** The owner marks the work complete, with evidence or (unless evidence is required) a written confirmation. */
  async requestVerification(tenant: TenantContext, id: string, input: CompletionDto, by: Performer) {
    return this.change(tenant, id, by, async ({ tx, action, actor }) => {
      if (action.status === 'closed' || action.status === 'awaiting_verification') {
        throw new ConflictException('This action is not in progress.');
      }
      if (input.method === 'confirmation' && action.evidenceRequired) {
        throw new ConflictException('Evidence is required for this action. Upload at least one file and submit it with evidence.');
      }
      if (input.method === 'evidence' && !(await this.hasUsableEvidence(tx, id))) {
        throw new ConflictException('Upload at least one piece of evidence first, or submit by written confirmation.');
      }
      await tx.action.update({
        where: { id },
        data: {
          status: 'awaiting_verification',
          completionMethod: input.method,
          completionNote: input.note,
          completedById: actor.id,
          completedByLinkId: null,
          externalContact: null,
          completedAt: new Date(),
        },
      });
      await this.log(tx, tenant.orgId, id, actor, 'verification_requested', {
        body: input.note,
        completionMethod: input.method,
        fromStatus: action.status,
        toStatus: 'awaiting_verification',
      });
      await this.notifier.notifyVerificationRequested(tx, tenant.orgId, id, actor.id, action.reference, action.title);
      return { verb: 'update', summary: `${action.reference} completed ${completionLabel[input.method]} and sent for verification` };
    });
  }

  async verify(tenant: TenantContext, id: string, input: VerifyDto, by: Performer) {
    return this.change(tenant, id, by, async ({ tx, action, actor }) => {
      if (action.status !== 'awaiting_verification') throw new ConflictException('Only actions awaiting verification can be verified.');

      if (input.decision === 'request_more') {
        if (!input.reason) invalid('reason', 'Say what further evidence is needed.');
        await tx.action.update({
          where: { id },
          data: { status: 'in_progress', ...this.noCompletion(), ...(input.requireEvidence ? { evidenceRequired: true } : {}) },
        });
        await this.log(tx, tenant.orgId, id, actor, 'more_evidence_requested', {
          body: input.reason + (input.requireEvidence ? ' Evidence is now required to close this action.' : ''),
          fromStatus: 'awaiting_verification',
          toStatus: 'in_progress',
        });
        return { verb: 'update', summary: `More evidence requested for ${action.reference}` };
      }

      if (!input.summary) invalid('summary', 'Write a closure summary.');
      const method: CompletionMethod = action.completionMethod ?? 'evidence';
      const items = await tx.evidence.findMany({ where: { actionId: id }, include: { file: { select: { scanStatus: true } } } });
      const accepted = items.filter((e) => input.acceptedEvidenceIds.includes(e.id));
      if (accepted.length !== input.acceptedEvidenceIds.length) invalid('acceptedEvidenceIds', 'Choose evidence of this action.');
      if (accepted.some((e) => e.file.scanStatus !== 'clean')) invalid('acceptedEvidenceIds', 'That file has not passed its security scan.');
      if ((method === 'evidence' || action.evidenceRequired) && !accepted.length) {
        invalid('acceptedEvidenceIds', 'Accept at least one piece of evidence.');
      }

      const reviewed = { reviewedById: actor.id, reviewedByName: actor.name, reviewedAt: new Date() };
      const acceptedIds = accepted.map((e) => e.id);
      await tx.evidence.updateMany({ where: { actionId: id, id: { in: acceptedIds } }, data: { status: 'accepted', ...reviewed } });
      await tx.evidence.updateMany({ where: { actionId: id, id: { notIn: acceptedIds } }, data: { status: 'rejected', ...reviewed } });
      await tx.action.update({
        where: { id },
        data: { status: 'closed', verifiedById: actor.id, verifiedAt: reviewed.reviewedAt, closureSummary: input.summary },
      });
      await this.log(tx, tenant.orgId, id, actor, 'verified', {
        body: input.summary,
        fromStatus: 'awaiting_verification',
        toStatus: 'closed',
      });
      return { verb: 'verify', summary: `Verified and closed ${action.reference} (completed ${completionLabel[method]})` };
    });
  }

  async reopen(tenant: TenantContext, id: string, input: ReopenDto, by: Performer) {
    return this.change(tenant, id, by, async ({ tx, action, actor }) => {
      if (action.status !== 'closed') throw new ConflictException('Only closed actions can be reopened.');
      await tx.action.update({
        where: { id },
        data: {
          status: 'in_progress',
          ...this.noCompletion(),
          verifiedById: null,
          verifiedAt: null,
          closureSummary: null,
          reopenCount: { increment: 1 },
        },
      });
      await this.log(tx, tenant.orgId, id, actor, 'reopened', { body: input.reason, fromStatus: 'closed', toStatus: 'in_progress' });
      return { verb: 'reopen', summary: `Reopened ${action.reference}: ${input.reason}` };
    });
  }

  /** Loads and locks the action, applies one change and records the difference. `null` means nothing changed. */
  private async change(
    tenant: TenantContext,
    id: string,
    by: Performer,
    work: (context: {
      tx: Prisma.TransactionClient;
      action: JoinedAction;
      actor: Actor;
      timezone: string;
    }) => Promise<{ verb: 'update' | 'verify' | 'reopen'; summary: string } | null>,
  ): Promise<ActionRecord> {
    return runInContext(this.prisma, tenant, async (tx) => {
      const action = await this.locked(tx, id);
      const actor = await this.actor(tx, by);
      const timezone = await this.timezone(tx, tenant.orgId);
      const outcome = await work({ tx, action, actor, timezone });
      const after = await this.findOrThrow(tx, id);
      if (outcome) {
        await this.audit.recordBy(tx, by, {
          action: outcome.verb,
          entityType: 'action',
          entityId: id,
          summary: outcome.summary,
          ...changes(this.audited(action), this.audited(after)),
        });
      }
      return actionRecord(after, timezone);
    });
  }

  private async withUpload<T>(
    tenant: TenantContext,
    id: string,
    file: UploadedFile | undefined,
    by: Performer,
    work: (context: { tx: Prisma.TransactionClient; action: JoinedAction; actor: Actor; stored: StoredFile }) => Promise<{ result: T; summary: string }>,
  ): Promise<T> {
    let stored: StoredFile | undefined;
    try {
      return await runInContext(this.prisma, tenant, async (tx) => {
        const action = await this.writable(tx, id);
        const actor = await this.actor(tx, by);
        stored = await this.files.storeUpload(tx, tenant, { buffer: file?.buffer, originalName: file?.originalname }, 'document', {
          by,
          entityType: 'action',
          entityId: id,
        });
        const { result, summary } = await work({ tx, action, actor, stored });
        await this.audit.recordBy(tx, by, {
          action: 'create',
          entityType: 'action',
          entityId: id,
          summary,
          after: { fileName: stored.name, scanStatus: stored.scanStatus },
        });
        return result;
      });
    } catch (error) {
      if (stored) await this.files.removeStored(stored.storageKey);
      throw error;
    }
  }

  private async findOrThrow(tx: Prisma.TransactionClient, id: string): Promise<JoinedAction> {
    const row = await tx.action.findUnique({ where: { id }, include: JOINED });
    if (!row) throw new NotFoundException('Action not found');
    return row;
  }

  /** One change at a time per action; refuses changes under an archived property. */
  private async locked(tx: Prisma.TransactionClient, id: string): Promise<JoinedAction> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${id}))`;
    const action = await this.findOrThrow(tx, id);
    if (action.property.status === 'archived') throw new ConflictException(ARCHIVED);
    return action;
  }

  private async writable(tx: Prisma.TransactionClient, id: string): Promise<JoinedAction> {
    const action = await this.locked(tx, id);
    if (action.status === 'closed') throw new ConflictException(CLOSED);
    return action;
  }

  private async hasUsableEvidence(tx: Prisma.TransactionClient, actionId: string): Promise<boolean> {
    return (await tx.evidence.count({ where: { actionId, status: { not: 'rejected' }, file: { scanStatus: 'clean' } } })) > 0;
  }

  private noCompletion() {
    return {
      completionMethod: null,
      completionNote: null,
      completedById: null,
      completedByLinkId: null,
      completedAt: null,
      externalContact: null,
    };
  }

  private async actor(tx: Prisma.TransactionClient, by: Performer): Promise<Actor> {
    return tx.user.findUniqueOrThrow({ where: { id: by.userId }, select: { id: true, name: true, role: true } });
  }

  private async assertOwner(tx: Prisma.TransactionClient, orgId: string, ownerId: string): Promise<string> {
    const owner = await tx.user.findFirst({ where: { id: ownerId, orgId, status: 'active' }, select: { name: true } });
    if (!owner) invalid('ownerId', 'Choose an active owner.');
    return owner.name;
  }

  private async timezone(tx: Prisma.TransactionClient, orgId: string): Promise<string> {
    return (await tx.organisation.findUniqueOrThrow({ where: { id: orgId }, select: { timezone: true } })).timezone;
  }

  private log(
    tx: Prisma.TransactionClient,
    orgId: string,
    actionId: string,
    actor: Actor,
    type: ActionUpdateType,
    extra: { body?: string; completionMethod?: CompletionMethod; fromStatus?: ActionStatus; toStatus?: ActionStatus } = {},
  ) {
    return addTimeline(tx, { orgId, actionId, authorUserId: actor.id, authorName: actor.name, type, ...extra });
  }

  private async views(tx: Prisma.TransactionClient, orgId: string, rows: JoinedAction[]): Promise<ActionView[]> {
    if (!rows.length) return [];
    const timezone = await this.timezone(tx, orgId);
    const ids = [...new Set(rows.flatMap((r) => [r.verifiedById, r.completedById]).filter((v): v is string => !!v))];
    const users = ids.length ? await tx.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : [];
    const names = new Map(users.map((u) => [u.id, u.name]));
    return rows.map((row) => {
      const completedByName = row.externalContact ?? (row.completedById ? names.get(row.completedById) : undefined);
      return {
        ...actionRecord(row, timezone),
        propertyName: row.property.name,
        ownerName: row.owner.name,
        ...(row.verifiedById ? { verifiedByName: names.get(row.verifiedById) ?? 'Org Admin' } : {}),
        ...(completedByName ? { completedByName } : {}),
      };
    });
  }

  private audited(row: ActionWithAttachments): Record<string, unknown> {
    return {
      title: row.title,
      description: row.description,
      priority: row.priority,
      ownerId: row.ownerId,
      dueDate: day(row.dueDate),
      status: row.status,
      evidenceRequired: row.evidenceRequired,
      completionMethod: row.completionMethod,
      completionNote: row.completionNote,
      closureSummary: row.closureSummary,
      reopenCount: row.reopenCount,
    };
  }
}
