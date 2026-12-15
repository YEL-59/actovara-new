import { ConflictException, GoneException, HttpException, Injectable, NotFoundException } from '@nestjs/common';
import { DbContext, runInContext } from '../../database/db-context';
import { PrismaService } from '../../database/prisma.service';
import type { CompletionMethod, Prisma, StoredFile } from '../../generated/prisma/client';
import { AuditService } from '../audit/audit.service';
import type { RequestInfo } from '../audit/request-info';
import { RateLimiter } from '../auth/rate-limit';
import { hashToken } from '../auth/session.service';
import { day } from '../certificates/certificate.view';
import { FilesService, SignedFileUrl } from '../files/files.service';
import type { UploadedFile } from '../files/upload';
import { addTimeline } from './action.view';
import { externalName } from './external-links.service';

/** Per link and client address, per minute (docs/14, section 6). */
export const LINK_READS = 60;
export const LINK_WRITES = 10;

const UNKNOWN = 'This link is not valid. Check you copied the whole address from the email.';

const REACH = {
  action: {
    include: {
      property: true,
      attachments: { include: { file: true }, orderBy: { createdAt: 'asc' } },
    },
  },
} as const;

type Reached = Prisma.ActionLinkGetPayload<{ include: typeof REACH }>;

interface Opened {
  tx: Prisma.TransactionClient;
  tenant: Extract<DbContext, { scope: 'tenant' }>;
  link: Reached;
}

/**
 * The page an external contact opens. The token limits the database to one organisation; every query here
 * is also limited to the link's own action. Nothing about owners, internal notes, other actions or other
 * contacts leaves the server, and nothing here can verify or close (docs/08, section 8; task 5.5).
 */
@Injectable()
export class PublicActionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly files: FilesService,
    private readonly audit: AuditService,
    private readonly limiter: RateLimiter,
  ) {}

  view(token: string, request: RequestInfo) {
    return this.open(token, request, 'read', async (opened) => {
      await opened.tx.actionLink.update({
        where: { id: opened.link.id },
        data: { accessCount: { increment: 1 }, lastAccessedAt: new Date() },
      });
      return this.build(opened);
    });
  }

  comment(token: string, body: string, request: RequestInfo) {
    return this.open(token, request, 'write', async (opened) => {
      const { link } = opened;
      if (link.action.status === 'closed') throw new ConflictException('This action has been verified and closed.');
      await this.log(opened, { type: 'external_comment', body });
      await this.record(opened, request, 'update', `External comment on ${link.action.reference}`);
      return this.build(opened);
    });
  }

  async uploadEvidence(token: string, description: string, file: UploadedFile | undefined, request: RequestInfo) {
    let stored: StoredFile | undefined;
    try {
      return await this.open(token, request, 'write', async (opened) => {
        const { tx, tenant, link } = opened;
        if (!link.allowEvidence) throw new ConflictException('Uploads are not enabled for this link.');
        this.assertOpenForInput(link);
        const name = externalName(link);
        stored = await this.files.storeUpload(tx, tenant, { buffer: file?.buffer, originalName: file?.originalname }, 'document', {
          externalActor: { id: link.id, name, request },
          entityType: 'action',
          entityId: link.actionId,
        });
        await tx.evidence.create({
          data: {
            orgId: tenant.orgId,
            actionId: link.actionId,
            fileId: stored.id,
            description,
            uploadedByLinkId: link.id,
            uploadedByName: name,
            external: true,
          },
        });
        await this.log(opened, { type: 'evidence_added', body: description });
        await this.record(opened, request, 'create', `External evidence added to ${link.action.reference}: ${stored.name}`);
        return this.build(opened);
      });
    } catch (error) {
      if (stored) await this.files.removeStored(stored.storageKey);
      throw error;
    }
  }

  /** Confirms completion. The action goes to the Org Admin for verification; it is never closed here. */
  complete(token: string, note: string, request: RequestInfo) {
    return this.open(token, request, 'write', async (opened) => {
      const { tx, link } = opened;
      const action = link.action;
      this.assertOpenForInput(link);
      const usable = { actionId: action.id, status: { not: 'rejected' as const }, file: { scanStatus: 'clean' as const } };
      const any = await tx.evidence.count({ where: usable });
      if (action.evidenceRequired && !any) {
        throw new ConflictException('This action needs a photo or document. Upload at least one before confirming completion.');
      }
      const mine = await tx.evidence.count({ where: { ...usable, uploadedByLinkId: link.id } });
      const method: CompletionMethod = mine || action.evidenceRequired ? 'evidence' : 'confirmation';
      const name = externalName(link);
      await tx.action.update({
        where: { id: action.id },
        data: {
          status: 'awaiting_verification',
          completionMethod: method,
          completionNote: note,
          completedById: null,
          completedByLinkId: link.id,
          externalContact: name,
          completedAt: new Date(),
        },
      });
      await this.log(opened, {
        type: 'verification_requested',
        body: note,
        completionMethod: method,
        fromStatus: action.status,
        toStatus: 'awaiting_verification',
      });
      await this.record(opened, request, 'update', `${name} confirmed completion of ${action.reference} by secure link`, {
        before: { status: action.status },
        after: { status: 'awaiting_verification', completionMethod: method },
      });
      return this.build(opened);
    });
  }

  /** Only the reference attachments of this link's action can be opened. */
  fileUrl(token: string, fileId: string, request: RequestInfo): Promise<SignedFileUrl> {
    return this.open(token, request, 'read', async (opened) => {
      const { tenant, link } = opened;
      const attachment = link.action.attachments.find((a) => a.fileId === fileId);
      if (!attachment) throw new NotFoundException('File not found');
      const signed = this.files.signDownload(tenant.orgId, attachment.file);
      await this.record(opened, request, 'download', `Downloaded ${attachment.file.name} from ${link.action.reference} by secure link`);
      return signed;
    });
  }

  /** Resolves the token, refuses withdrawn, expired and unavailable links, and locks the action for writes. */
  private async open<T>(token: string, request: RequestInfo, kind: 'read' | 'write', work: (opened: Opened) => Promise<T>): Promise<T> {
    const [found] = await this.prisma.$queryRaw<{ link_id: string; org_id: string; action_id: string }[]>`
      SELECT link_id, org_id, action_id FROM action_link_by_hash(${hashToken(token)})`;
    if (!found) throw new NotFoundException(UNKNOWN);

    const wait = this.limiter.hit(`action-link:${kind}:${found.link_id}:${request.ip}`, kind === 'read' ? LINK_READS : LINK_WRITES);
    if (wait !== null) throw new HttpException('Too many requests. Wait a minute and try again.', 429);

    const tenant = { scope: 'tenant' as const, orgId: found.org_id };
    return runInContext(this.prisma, tenant, async (tx) => {
      if (kind === 'write') await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${found.action_id}))`;
      const link = await tx.actionLink.findUnique({ where: { id: found.link_id }, include: REACH });
      const org = await tx.organisation.findUnique({ where: { id: found.org_id }, select: { status: true } });
      if (!link || !org) throw new NotFoundException(UNKNOWN);
      if (link.revokedAt) throw new GoneException('The property manager has withdrawn this link.');
      if (link.expiresAt.getTime() <= Date.now()) {
        throw new GoneException('This link has expired. Ask the property manager to send a new one.');
      }
      if (org.status === 'suspended' || link.action.property.status === 'archived') {
        throw new GoneException('This action is no longer available.');
      }
      return work({ tx, tenant, link });
    });
  }

  private assertOpenForInput(link: Reached): void {
    if (link.action.status === 'closed') {
      throw new ConflictException('This action has been verified and closed. No further changes are needed.');
    }
    if (link.action.status === 'awaiting_verification') {
      throw new ConflictException('Completion has already been submitted and is waiting for the property manager to review it.');
    }
  }

  private log(
    { tx, tenant, link }: Opened,
    entry: Pick<Prisma.ActionUpdateUncheckedCreateInput, 'type' | 'body' | 'completionMethod' | 'fromStatus' | 'toStatus'>,
  ) {
    return addTimeline(tx, {
      orgId: tenant.orgId,
      actionId: link.actionId,
      authorLinkId: link.id,
      authorName: externalName(link),
      external: true,
      ...entry,
    });
  }

  private record(
    { tx, tenant, link }: Opened,
    request: RequestInfo,
    action: 'create' | 'update' | 'download',
    summary: string,
    diff: { before?: Record<string, unknown>; after?: Record<string, unknown> } = {},
  ) {
    return this.audit.record(tx, {
      orgId: tenant.orgId,
      actor: { id: link.id, name: externalName(link), role: 'external' },
      action,
      entityType: 'action',
      entityId: link.actionId,
      summary,
      ...diff,
      request,
    });
  }

  /** The whole of what an external contact may see. Add a field here only on purpose. */
  private async build({ tx, tenant, link }: Opened) {
    const action = await tx.action.findUniqueOrThrow({ where: { id: link.actionId } });
    const org = await tx.organisation.findUniqueOrThrow({ where: { id: tenant.orgId }, select: { name: true } });
    const updates = await tx.actionUpdate.findMany({
      where: { actionId: link.actionId, createdAt: { gte: link.createdAt } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    const property = link.action.property;

    type Entry = { _id: string; at: string; author: string; kind: 'sent' | 'comment' | 'evidence' | 'submitted' | 'returned' | 'closed'; body?: string };
    const history: Entry[] = [
      { _id: `sent_${link.id}`, at: link.createdAt.toISOString(), author: link.createdByName, kind: 'sent', ...(link.message ? { body: link.message } : {}) },
    ];
    let submitted = false;
    for (const u of updates) {
      const base = { _id: u.id, at: u.createdAt.toISOString() };
      const body = u.body ? { body: u.body } : {};
      const mine = u.external && u.authorLinkId === link.id;
      if (mine && u.type === 'external_comment') history.push({ ...base, author: 'You', kind: 'comment', ...body });
      else if (mine && u.type === 'evidence_added') history.push({ ...base, author: 'You', kind: 'evidence', ...body });
      else if (mine && u.type === 'verification_requested') {
        submitted = true;
        history.push({ ...base, author: 'You', kind: 'submitted', ...body });
      } else if (submitted && u.type === 'more_evidence_requested') {
        // The reply to this contact's own submission.
        submitted = false;
        history.push({ ...base, author: org.name, kind: 'returned', ...body });
      } else if (u.type === 'verified') history.push({ ...base, author: org.name, kind: 'closed' });
    }

    return {
      organisationName: org.name,
      propertyName: property.name,
      address: [property.addressLine1, property.addressLine2, property.city, property.postcode].filter(Boolean).join(', '),
      reference: action.reference,
      title: action.title,
      ...(action.description ? { description: action.description } : {}),
      priority: action.priority,
      dueDate: day(action.dueDate),
      status: action.status,
      ...(link.message ? { message: link.message } : {}),
      contactName: link.contactName,
      allowEvidence: link.allowEvidence,
      evidenceRequired: action.evidenceRequired,
      expiresAt: link.expiresAt.toISOString(),
      attachments: link.action.attachments.map((a) => ({
        _id: a.fileId,
        name: a.file.name,
        mimeType: a.file.mimeType,
        sizeBytes: a.file.sizeBytes,
        ...(a.description ? { description: a.description } : {}),
      })),
      history,
      awaitingReview: action.status === 'awaiting_verification' && action.completedByLinkId === link.id,
    };
  }
}
