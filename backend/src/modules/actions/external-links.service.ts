import { randomBytes } from 'node:crypto';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BackgroundTasks } from '../../common/background';
import type { Env } from '../../config/env';
import { DbContext, runInContext } from '../../database/db-context';
import { PrismaService } from '../../database/prisma.service';
import type { ActionLink, ContactRole } from '../../generated/prisma/client';
import { AuditService, Performer } from '../audit/audit.service';
import { hashToken } from '../auth/session.service';
import { EmailService } from '../email/email.service';
import { renderEmail } from '../email/templates';
import { todayInTimezone } from '../status/status.engine';
import { addTimeline, linkView } from './action.view';
import { SendActionLinkDto } from './external-links.dto';

type TenantContext = Extract<DbContext, { scope: 'tenant' }>;

export const CONTACT_ROLE_LABEL: Record<ContactRole, string> = {
  contractor: 'Contractor',
  facilities_manager: 'Facilities manager',
  landlord: 'Landlord',
  tenant: 'Tenant',
  resident: 'Resident',
  other: 'External contact',
};

/** "Mark Ellis (Contractor, Northfield Electrical)": how the contact appears on the timeline. */
export const externalName = (link: Pick<ActionLink, 'contactName' | 'contactRole' | 'contactCompany'>) =>
  `${link.contactName} (${[CONTACT_ROLE_LABEL[link.contactRole], link.contactCompany].filter(Boolean).join(', ')})`;

/** Sending one action by secure link: random token stored only as a hash, expiring and withdrawable (task 5.4). */
@Injectable()
export class ExternalLinksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly email: EmailService,
    private readonly audit: AuditService,
    private readonly background: BackgroundTasks,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async list(tenant: TenantContext, actionId: string) {
    return runInContext(this.prisma, tenant, async (tx) => {
      if (!(await tx.action.findUnique({ where: { id: actionId }, select: { id: true } }))) {
        throw new NotFoundException('Action not found');
      }
      const rows = await tx.actionLink.findMany({ where: { actionId }, orderBy: { createdAt: 'desc' } });
      return rows.map(linkView);
    });
  }

  /** The address is returned once, for copying; afterwards only its last characters are kept. */
  async send(tenant: TenantContext, actionId: string, input: SendActionLinkDto, by: Performer) {
    const token = randomBytes(32).toString('base64url');
    const url = new URL(`/action-link/${token}`, this.config.get('APP_URL', { infer: true })).toString();

    const result = await runInContext(this.prisma, tenant, async (tx) => {
      const action = await tx.action.findUnique({
        where: { id: actionId },
        include: { property: { select: { name: true, status: true } } },
      });
      if (!action) throw new NotFoundException('Action not found');
      if (action.status === 'closed') throw new ConflictException('A closed action cannot be sent. Reopen it first.');
      if (action.property.status === 'archived') {
        throw new ConflictException('This property is archived. Restore it before making changes.');
      }

      const user = await tx.user.findUniqueOrThrow({ where: { id: by.userId }, select: { name: true } });
      const org = await tx.organisation.findUniqueOrThrow({ where: { id: tenant.orgId }, select: { name: true, timezone: true } });
      const now = new Date();
      const link = await tx.actionLink.create({
        data: {
          orgId: tenant.orgId,
          actionId,
          contactName: input.name,
          contactEmail: input.email.toLowerCase(),
          contactRole: input.role,
          contactCompany: input.company || null,
          message: input.message || null,
          // The contact must be able to upload when the action cannot be completed without evidence.
          allowEvidence: input.allowEvidence || action.evidenceRequired,
          tokenHash: hashToken(token),
          tokenHint: token.slice(-6),
          expiresAt: new Date(now.getTime() + input.days * 86_400_000),
          createdById: by.userId,
          createdByName: user.name,
          createdAt: now,
        },
      });

      const rendered = renderEmail('action_external', {
        contactName: link.contactName,
        organisationName: org.name,
        reference: action.reference,
        title: action.title,
        propertyName: action.property.name,
        ...(link.message ? { message: link.message } : {}),
        expiresOn: todayInTimezone(org.timezone, link.expiresAt),
        url,
      });
      const notificationId = await this.email.queue(tx, {
        orgId: tenant.orgId,
        type: 'action_external',
        to: link.contactEmail,
        subject: rendered.subject,
        entityType: 'action',
        entityId: actionId,
      });

      const who = externalName(link);
      await addTimeline(tx, {
        orgId: tenant.orgId,
        actionId,
        authorUserId: by.userId,
        authorName: user.name,
        type: 'sent_to_contact',
        body: `Sent by email to ${who} at ${link.contactEmail}.${link.message ? ` Message: ${link.message}` : ''}`,
      });
      await this.audit.recordBy(tx, by, {
        action: 'share',
        entityType: 'action',
        entityId: actionId,
        summary: `Sent ${action.reference} to external contact ${who} <${link.contactEmail}>`,
        after: { linkId: link.id, expiresAt: link.expiresAt.toISOString(), allowEvidence: link.allowEvidence },
      });
      return { link, rendered, notificationId: notificationId! };
    });

    this.background.run('send-action-link', async () => {
      const outcome = await this.email.deliver(tenant, result.notificationId, () => result.rendered);
      if (outcome === 'skipped') return;
      await runInContext(this.prisma, tenant, (tx) =>
        tx.actionLink.updateMany({ where: { id: result.link.id, emailStatus: 'queued' }, data: { emailStatus: outcome } }),
      );
    });

    return { link: linkView(result.link), url };
  }

  async revoke(tenant: TenantContext, linkId: string, by: Performer) {
    return runInContext(this.prisma, tenant, async (tx) => {
      const link = await tx.actionLink.findUnique({
        where: { id: linkId },
        include: { action: { select: { property: { select: { status: true } } } } },
      });
      if (!link) throw new NotFoundException('Link not found');
      if (link.action.property.status === 'archived') {
        throw new ConflictException('This property is archived. Restore it before making changes.');
      }
      const user = await tx.user.findUniqueOrThrow({ where: { id: by.userId }, select: { name: true } });
      const { count } = await tx.actionLink.updateMany({
        where: { id: linkId, revokedAt: null },
        data: { revokedAt: new Date(), revokedById: by.userId, revokedByName: user.name },
      });
      if (!count) throw new ConflictException('This link is already withdrawn.');

      await addTimeline(tx, {
        orgId: tenant.orgId,
        actionId: link.actionId,
        authorUserId: by.userId,
        authorName: user.name,
        type: 'external_link_revoked',
        body: `Link for ${externalName(link)} withdrawn.`,
      });
      await this.audit.recordBy(tx, by, {
        action: 'revoke',
        entityType: 'action',
        entityId: link.actionId,
        summary: `Withdrew the external link for ${link.contactName}`,
        after: { linkId },
      });
      return linkView(await tx.actionLink.findUniqueOrThrow({ where: { id: linkId } }));
    });
  }
}
