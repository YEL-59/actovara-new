import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BackgroundTasks } from '../../common/background';
import type { Env } from '../../config/env';
import type { DbContext } from '../../database/db-context';
import type { Prisma } from '../../generated/prisma/client';
import { day } from '../certificates/certificate.view';
import { EmailService } from '../email/email.service';
import { RenderedEmail, renderEmail } from '../email/templates';
import { FILE_SIGNING_SECRET } from '../files/files.service';
import { readPrefs } from './preferences';
import { signUnsubscribe } from './unsubscribe-token';

export interface PendingNotification {
  id: string;
  rendered: RenderedEmail;
}

/** Links used in notification emails, and the email sent when someone else gives a user an action. */
@Injectable()
export class Notifier {
  constructor(
    private readonly email: EmailService,
    private readonly background: BackgroundTasks,
    private readonly config: ConfigService<Env, true>,
    @Inject(FILE_SIGNING_SECRET) private readonly secret: string,
  ) {}

  appLink(path: string): string {
    return `${this.config.get('APP_URL', { infer: true }).replace(/\/+$/, '')}${path}`;
  }

  unsubscribeLink(orgId: string, userId: string): string {
    return this.appLink(`/unsubscribe/${signUnsubscribe(orgId, userId, this.secret)}`);
  }

  /** Queue in the transaction that assigns the action, then pass the result to `sendLater`. */
  async queueAssignment(tx: Prisma.TransactionClient, orgId: string, actionId: string, actorId: string): Promise<PendingNotification | null> {
    const action = await tx.action.findUniqueOrThrow({ where: { id: actionId }, include: { owner: true, property: { select: { name: true } } } });
    const owner = action.owner;
    if (owner.id === actorId || owner.status !== 'active' || readPrefs(owner.notificationPrefs).unsubscribed) return null;
    const rendered = renderEmail('action_assigned', {
      name: owner.name,
      reference: action.reference,
      title: action.title,
      propertyName: action.property.name,
      dueDate: day(action.dueDate)!,
      url: this.appLink(`/actions/${actionId}`),
      unsubscribeUrl: this.unsubscribeLink(orgId, owner.id),
    });
    const id = await this.email.queue(tx, {
      orgId,
      type: 'action_assigned',
      to: owner.email,
      subject: rendered.subject,
      userId: owner.id,
      entityType: 'action',
      entityId: actionId,
    });
    return id ? { id, rendered } : null;
  }

  sendLater(context: DbContext, pending: PendingNotification | null): void {
    if (!pending) return;
    this.background.run('notification email', () => this.email.deliver(context, pending.id, () => pending.rendered));
  }
}
