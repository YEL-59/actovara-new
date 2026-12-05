import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { DbContext, runInContext } from '../../database/db-context';
import { PrismaService } from '../../database/prisma.service';
import type { NotificationType, Prisma } from '../../generated/prisma/client';
import { RenderedEmail, singleLine } from './templates';
import { EMAIL_TRANSPORT, EmailTransport, PermanentEmailError } from './transport';

export const EMAIL_RETRY_DELAYS = Symbol('EMAIL_RETRY_DELAYS');
/** Waits before the second and third attempt. */
const DEFAULT_DELAYS = [2_000, 10_000];

export interface QueuedEmail {
  orgId: string | null;
  type: NotificationType;
  to: string;
  subject: string;
  userId?: string;
  entityType?: 'certificate' | 'action' | 'user';
  entityId?: string;
  threshold?: number;
  /** The same key is only ever queued once. */
  dedupeKey?: string;
}

/** Error text is stored and logged, so links (which may carry tokens) are removed. */
export const safeError = (error: unknown) =>
  (error instanceof Error ? error.message : String(error)).replace(/https?:\/\/\S+/gi, '[link]').slice(0, 300);

/**
 * `NotificationLog` is the delivery log. Retries run inside this process: a message still `queued`
 * after a restart is not resent until a durable worker exists (planned with reminders, task 7.4).
 */
@Injectable()
export class EmailService {
  private readonly logger = new Logger('Email');
  private readonly delays: number[];

  constructor(
    private readonly prisma: PrismaService,
    @Inject(EMAIL_TRANSPORT) private readonly transport: EmailTransport,
    @Optional() @Inject(EMAIL_RETRY_DELAYS) delays?: number[],
  ) {
    this.delays = delays ?? DEFAULT_DELAYS;
  }

  /** Records the message in the transaction that causes it. Returns null if `dedupeKey` was already used. */
  async queue(tx: Prisma.TransactionClient, email: QueuedEmail): Promise<string | null> {
    const id = randomUUID();
    const { to, subject, ...rest } = email;
    const { count } = await tx.notificationLog.createMany({
      data: [{ id, ...rest, recipientEmail: singleLine(to), subject: singleLine(subject) }],
      skipDuplicates: true,
    });
    return count === 1 ? id : null;
  }

  /**
   * Sends a queued message after its transaction has committed. `build` runs at send time, so link
   * tokens never have to be stored in the queue.
   */
  async deliver(context: DbContext, id: string, build: () => RenderedEmail | Promise<RenderedEmail>): Promise<'sent' | 'failed' | 'skipped'> {
    const row = await runInContext(this.prisma, context, (tx) => tx.notificationLog.findUnique({ where: { id } }));
    if (!row || row.status !== 'queued') return 'skipped';

    let attempts = row.attempts;
    for (;;) {
      attempts += 1;
      try {
        const rendered = await build();
        const { providerMessageId } = await this.transport.send({ ...rendered, to: row.recipientEmail });
        await this.update(context, id, { status: 'sent', attempts, providerMessageId, sentAt: new Date(), lastError: null });
        return 'sent';
      } catch (error) {
        const lastError = safeError(error);
        const final = error instanceof PermanentEmailError || attempts > this.delays.length;
        await this.update(context, id, { status: final ? 'failed' : 'queued', attempts, lastError });
        this.logger.warn({ notificationId: id, attempts, final, reason: lastError }, 'Email delivery failed');
        if (final) return 'failed';
        await new Promise((resolve) => setTimeout(resolve, this.delays[attempts - 1]));
      }
    }
  }

  private async update(context: DbContext, id: string, data: Prisma.NotificationLogUpdateManyMutationInput): Promise<void> {
    await runInContext(this.prisma, context, (tx) => tx.notificationLog.updateMany({ where: { id }, data }));
  }
}
