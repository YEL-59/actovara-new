import { BadRequestException } from '@nestjs/common';
import { ContactService } from './contact.service';
import type { SubmitContactDto } from './contact.dto';

/** A fake Prisma client: enough for `runInContext` (a transaction) and the two tables the service uses. */
function fakePrisma(topics: string[]) {
  const contactMessage = { create: jest.fn(async ({ data }: { data: object }) => ({ id: 'm1', ...data })) };
  const tx = { $executeRaw: jest.fn(async () => 1), contactMessage };
  const prisma = {
    $transaction: jest.fn(async (work: (t: typeof tx) => Promise<unknown>) => work(tx)),
    siteSettings: { findUnique: jest.fn(async () => ({ contactTopics: topics })) },
  };
  return { prisma, contactMessage, siteSettings: prisma.siteSettings };
}

const base: SubmitContactDto = {
  name: 'Ann Lee',
  email: 'ann@example.com',
  topic: 'Billing or plan',
  message: 'Please tell me how billing works for two properties.',
};

describe('contact form submission', () => {
  it('stores a valid message and reports it as received', async () => {
    const { prisma, contactMessage } = fakePrisma(['Billing or plan']);
    const service = new ContactService(prisma as never, {} as never);

    await expect(service.submit(base)).resolves.toEqual({ received: true });
    expect(contactMessage.create).toHaveBeenCalledWith({
      data: { name: 'Ann Lee', email: 'ann@example.com', company: '', topic: 'Billing or plan', message: base.message },
    });
  });

  it('answers a filled-in honeypot like a real message but stores nothing', async () => {
    const { prisma, contactMessage, siteSettings } = fakePrisma(['Billing or plan']);
    const service = new ContactService(prisma as never, {} as never);

    await expect(service.submit({ ...base, website: 'http://spam.example' })).resolves.toEqual({ received: true });
    expect(contactMessage.create).not.toHaveBeenCalled();
    expect(siteSettings.findUnique).not.toHaveBeenCalled();
  });

  it('rejects a topic that the platform admin has not offered', async () => {
    const { prisma, contactMessage } = fakePrisma(['Billing or plan']);
    const service = new ContactService(prisma as never, {} as never);

    await expect(service.submit({ ...base, topic: 'Something invented' })).rejects.toBeInstanceOf(BadRequestException);
    expect(contactMessage.create).not.toHaveBeenCalled();
  });
});
