import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env';
import { DbContext, runInContext } from '../../database/db-context';
import { PrismaService } from '../../database/prisma.service';
import type { Organisation, Prisma, User } from '../../generated/prisma/client';
import { day } from '../certificates/certificate.view';
import { EmailService, QueuedEmail } from '../email/email.service';
import { RenderedEmail, renderEmail } from '../email/templates';
import { daysUntil, isActionOverdue } from '../status/status.engine';
import { Notifier, PendingNotification } from './notifier';
import { dueThreshold, readPrefs, userSchedule } from './preferences';

/** Nothing is sent before this hour in the organisation's own timezone. */
export const SEND_FROM_HOUR = 7;
const TICK_MS = 60 * 60_000;
const FIRST_TICK_MS = 30_000;
/** A message still queued after this long was lost by a restart. */
const STALE_MS = 15 * 60_000;
const MAX_ATTEMPTS = 6;

export interface ReminderRun {
  sent: number;
  failed: number;
  organisationsFailed: number;
}

function localHour(timezone: string, now: Date): number {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', hourCycle: 'h23' }).format(now));
}

const longDay = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso));

/**
 * Certificate expiry and overdue action emails (tasks 7.4 and 7.5). It runs every hour inside the API
 * process; the delivery log's unique key makes each reminder go out once, however often it runs.
 */
@Injectable()
export class ReminderService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('Reminders');
  private timers: NodeJS.Timeout[] = [];
  private running: Promise<ReminderRun> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly email: EmailService,
    private readonly notifier: Notifier,
    private readonly config: ConfigService<Env, true>,
  ) {}

  onApplicationBootstrap(): void {
    if (this.config.get('NODE_ENV', { infer: true }) === 'test') return;
    const tick = () => void this.run().catch((error: unknown) => this.logger.error({ err: error }, 'ALERT: the reminder job failed'));
    this.timers = [setTimeout(tick, FIRST_TICK_MS), setInterval(tick, TICK_MS)];
    for (const timer of this.timers) timer.unref();
  }

  async onApplicationShutdown(): Promise<void> {
    for (const timer of this.timers) clearTimeout(timer);
    await this.running?.catch(() => undefined);
  }

  /** `now` is passed in so that every threshold can be tested with a fixed clock. */
  run(now: Date = new Date()): Promise<ReminderRun> {
    this.running ??= this.runOnce(now).finally(() => (this.running = null));
    return this.running;
  }

  private async runOnce(now: Date): Promise<ReminderRun> {
    const organisations = await runInContext(this.prisma, { scope: 'platform' }, (tx) =>
      tx.organisation.findMany({ where: { status: 'active' }, select: { id: true, timezone: true } }),
    );
    const result: ReminderRun = { sent: 0, failed: 0, organisationsFailed: 0 };
    for (const organisation of organisations) {
      try {
        if (localHour(organisation.timezone, now) < SEND_FROM_HOUR) continue;
        const context: DbContext = { scope: 'tenant', orgId: organisation.id };
        const pending = await runInContext(this.prisma, context, (tx) => this.collect(tx, organisation.id, now), { timeout: 60_000 });
        for (const message of pending) {
          const outcome = await this.email.deliver(context, message.id, () => message.rendered);
          if (outcome === 'sent') result.sent += 1;
          if (outcome === 'failed') result.failed += 1;
        }
      } catch (error) {
        result.organisationsFailed += 1;
        this.logger.error({ err: error, orgId: organisation.id }, 'ALERT: reminders failed for an organisation');
      }
    }
    if (result.failed) this.logger.error({ ...result }, 'ALERT: some reminder emails were not delivered');
    return result;
  }

  private async collect(tx: Prisma.TransactionClient, orgId: string, now: Date): Promise<PendingNotification[]> {
    const organisation = await tx.organisation.findUniqueOrThrow({ where: { id: orgId } });
    const users = await tx.user.findMany({ where: { orgId } });
    return [...(await this.certificates(tx, organisation, users, now)), ...(await this.overdueActions(tx, organisation, users, now))];
  }

  private async certificates(tx: Prisma.TransactionClient, organisation: Organisation, users: User[], now: Date): Promise<PendingNotification[]> {
    const certificates = await tx.certificate.findMany({
      where: {
        orgId: organisation.id,
        isCurrent: true,
        expiryDate: { not: null },
        property: { status: 'active' },
        requirement: { applicability: 'applicable' },
        complianceType: { storeOnly: false },
      },
      include: { property: { select: { id: true, name: true, managerId: true } }, complianceType: { select: { name: true } } },
    });
    const byId = new Map(users.map((u) => [u.id, u]));
    const byEmail = new Map(users.map((u) => [u.email.toLowerCase(), u]));
    const admins = users.filter((u) => u.role === 'org_admin' && u.status === 'active').map((u) => u.email);
    const pending: PendingNotification[] = [];

    for (const certificate of certificates) {
      const expiry = day(certificate.expiryDate!)!;
      const days = daysUntil(expiry, organisation.timezone, now);
      if (days < 0 || days > 365) continue;

      const manager = certificate.property.managerId ? byId.get(certificate.property.managerId) : undefined;
      const listed = organisation.reminderRecipients.length ? organisation.reminderRecipients : admins;
      const addresses = new Map([...(manager ? [manager.email] : []), ...listed].map((a) => [a.toLowerCase(), a]));

      for (const [key, address] of addresses) {
        const user = byEmail.get(key);
        let schedule = organisation.reminderThresholds;
        if (user) {
          const prefs = readPrefs(user.notificationPrefs);
          if (user.status !== 'active' || prefs.unsubscribed) continue;
          schedule = userSchedule(organisation.reminderThresholds, prefs);
        }
        const threshold = dueThreshold(schedule, days);
        if (threshold === undefined) continue;

        const rendered = renderEmail('cert_expiry', {
          name: user?.name ?? 'there',
          documentType: certificate.complianceType.name,
          propertyName: certificate.property.name,
          expiryDate: longDay(expiry),
          days,
          url: this.notifier.appLink(`/properties/${certificate.property.id}`),
          ...(user ? { unsubscribeUrl: this.notifier.unsubscribeLink(organisation.id, user.id) } : {}),
        });
        const message = await this.claim(tx, rendered, {
          orgId: organisation.id,
          type: 'cert_expiry',
          to: address,
          subject: rendered.subject,
          userId: user?.id,
          entityType: 'certificate',
          entityId: certificate.id,
          threshold,
          dedupeKey: `cert:${certificate.id}:${threshold}:${key}`,
        });
        if (message) pending.push(message);
      }
    }
    return pending;
  }

  private async overdueActions(tx: Prisma.TransactionClient, organisation: Organisation, users: User[], now: Date): Promise<PendingNotification[]> {
    const actions = await tx.action.findMany({
      // Work waiting for verification is no longer the owner's to do.
      where: { orgId: organisation.id, status: { in: ['open', 'in_progress'] }, property: { status: 'active' } },
      include: { property: { select: { name: true } } },
    });
    const byId = new Map(users.map((u) => [u.id, u]));
    const pending: PendingNotification[] = [];

    for (const action of actions) {
      const due = day(action.dueDate)!;
      if (!isActionOverdue({ status: action.status, dueDate: due }, organisation.timezone, now)) continue;
      const owner = byId.get(action.ownerId);
      if (!owner || owner.status !== 'active') continue;
      const prefs = readPrefs(owner.notificationPrefs);
      if (prefs.unsubscribed || !prefs.overdueActions) continue;

      const rendered = renderEmail('action_overdue', {
        name: owner.name,
        reference: action.reference,
        title: action.title,
        propertyName: action.property.name,
        dueDate: longDay(due),
        url: this.notifier.appLink(`/actions/${action.id}`),
        unsubscribeUrl: this.notifier.unsubscribeLink(organisation.id, owner.id),
      });
      const message = await this.claim(tx, rendered, {
        orgId: organisation.id,
        type: 'action_overdue',
        to: owner.email,
        subject: rendered.subject,
        userId: owner.id,
        entityType: 'action',
        entityId: action.id,
        dedupeKey: `overdue:${action.id}:${due}:${owner.id}`,
      });
      if (message) pending.push(message);
    }
    return pending;
  }

  /** A new message, or an earlier one that failed or was lost and may be tried again. Otherwise null. */
  private async claim(tx: Prisma.TransactionClient, rendered: RenderedEmail, email: QueuedEmail & { dedupeKey: string }): Promise<PendingNotification | null> {
    const id = await this.email.queue(tx, email);
    if (id) return { id, rendered };
    const earlier = await tx.notificationLog.findUnique({ where: { dedupeKey: email.dedupeKey } });
    if (!earlier || earlier.attempts >= MAX_ATTEMPTS) return null;
    const lost = earlier.status === 'queued' && Date.now() - earlier.createdAt.getTime() > STALE_MS;
    if (earlier.status !== 'failed' && !lost) return null;
    await tx.notificationLog.updateMany({ where: { id: earlier.id }, data: { status: 'queued' } });
    return { id: earlier.id, rendered };
  }
}
