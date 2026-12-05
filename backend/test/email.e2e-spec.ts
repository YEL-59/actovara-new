/** Delivery log and retries (task 3.1) against a real database; rolled back at the end. */
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../src/database/prisma.service';
import { EmailService } from '../src/modules/email/email.service';
import { EmailTransport, PermanentEmailError, TestTransport, UnconfiguredTransport } from '../src/modules/email/transport';
import { openSandbox } from './support/sandbox';

describe('EmailService', () => {
  const orgId = randomUUID();
  const context = { scope: 'tenant' as const, orgId };
  const rendered = { subject: 's', text: 't', html: 'h' };
  let box: Awaited<ReturnType<typeof openSandbox>>;

  beforeAll(async () => {
    box = await openSandbox();
    await box.use({ scope: 'platform' });
    await box.tx.organisation.create({ data: { id: orgId, name: 'T', email: 't@x.test', addressLine1: '1', city: 'L', postcode: 'SW1A 1AA', dueSoonDays: 60, seatLimit: 5 } });
  });
  afterAll(() => box.close());

  const service = (transport: EmailTransport) => new EmailService(box.prisma as unknown as PrismaService, transport, [0, 0]);

  async function queued(email: EmailService, extra: { dedupeKey?: string } = {}) {
    await box.use(context);
    return email.queue(box.tx, { orgId, type: 'cert_expiry', to: 'ann@x.test', subject: 'Expiry', ...extra });
  }
  async function log(id: string) {
    await box.use(context);
    return box.tx.notificationLog.findUniqueOrThrow({ where: { id } });
  }
  const failing = (errors: Error[]): EmailTransport => ({
    send: async () => {
      const error = errors.shift();
      if (error) throw error;
      return { providerMessageId: 'ok-1' };
    },
  });

  it('sends in test mode and records it', async () => {
    const transport = new TestTransport();
    const email = service(transport);
    const id = (await queued(email))!;
    expect((await log(id)).status).toBe('queued');
    expect(await email.deliver(context, id, () => rendered)).toBe('sent');
    expect(transport.outbox).toEqual([{ ...rendered, to: 'ann@x.test' }]);
    expect(await log(id)).toMatchObject({ status: 'sent', attempts: 1, lastError: null });
    expect((await log(id)).sentAt).not.toBeNull();
  });

  it('never sends the same message twice', async () => {
    const transport = new TestTransport();
    const email = service(transport);
    const id = (await queued(email, { dedupeKey: `k-${orgId}` }))!;
    expect(await queued(email, { dedupeKey: `k-${orgId}` })).toBeNull();
    await email.deliver(context, id, () => rendered);
    expect(await email.deliver(context, id, () => rendered)).toBe('skipped');
    expect(transport.outbox).toHaveLength(1);
  });

  it('retries a temporary failure', async () => {
    const email = service(failing([new Error('timeout')]));
    const id = (await queued(email))!;
    expect(await email.deliver(context, id, () => rendered)).toBe('sent');
    expect(await log(id)).toMatchObject({ status: 'sent', attempts: 2, providerMessageId: 'ok-1' });
  });

  it('gives up after three attempts and logs why, without links', async () => {
    const email = service(failing(['a', 'b', 'c', 'd'].map((x) => new Error(`${x} https://x.test/token/secret`))));
    const id = (await queued(email))!;
    expect(await email.deliver(context, id, () => rendered)).toBe('failed');
    expect(await log(id)).toMatchObject({ status: 'failed', attempts: 3, lastError: 'c [link]' });
  });

  it('does not retry a permanent failure', async () => {
    const email = service(failing([new PermanentEmailError('bad address')]));
    const id = (await queued(email))!;
    expect(await email.deliver(context, id, () => rendered)).toBe('failed');
    expect(await log(id)).toMatchObject({ status: 'failed', attempts: 1, lastError: 'bad address' });
  });

  it('marks production mail as failed while no provider exists', async () => {
    const email = service(new UnconfiguredTransport());
    const id = (await queued(email))!;
    expect(await email.deliver(context, id, () => rendered)).toBe('failed');
    expect((await log(id)).lastError).toMatch(/No email provider/);
  });
});
