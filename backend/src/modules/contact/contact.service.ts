import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { DbContext, runInContext } from '../../database/db-context';
import type { ContactMessage } from '../../generated/prisma/client';
import { AuditService, Performer } from '../audit/audit.service';
import { SubmitContactDto, UpdateContactStatusDto } from './contact.dto';

const SITE_ID = 'site';
const PLATFORM: DbContext = { scope: 'platform' };

/** What the admin inbox shows. The honeypot field is never stored. */
export function contactView(row: ContactMessage) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    company: row.company,
    topic: row.topic,
    message: row.message,
    status: row.status,
    createdAt: row.createdAt,
    handledAt: row.handledAt,
  };
}

@Injectable()
export class ContactService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Stores a message from the public form. A filled-in honeypot gets the same success reply as a real
   * message, so the bot learns nothing and nothing is stored.
   */
  async submit(input: SubmitContactDto): Promise<{ received: true }> {
    if (input.website && input.website.trim() !== '') return { received: true };

    const site = await this.prisma.siteSettings.findUnique({ where: { id: SITE_ID }, select: { contactTopics: true } });
    const topics = site?.contactTopics ?? [];
    if (!topics.includes(input.topic)) {
      throw new BadRequestException({
        message: 'Choose a topic from the list.',
        errorSources: [{ path: 'topic', message: 'Choose a topic from the list.' }],
      });
    }

    await runInContext(this.prisma, PLATFORM, (tx) =>
      tx.contactMessage.create({
        data: {
          name: input.name,
          email: input.email,
          company: input.company ?? '',
          topic: input.topic,
          message: input.message,
        },
      }),
    );
    return { received: true };
  }

  /** Platform-admin inbox, newest first. */
  async list(status?: 'open' | 'closed') {
    return runInContext(this.prisma, PLATFORM, async (tx) => {
      const rows = await tx.contactMessage.findMany({
        where: status ? { status } : undefined,
        orderBy: { createdAt: 'desc' },
        take: 200,
      });
      const open = await tx.contactMessage.count({ where: { status: 'open' } });
      return { open, items: rows.map(contactView) };
    });
  }

  async setStatus(id: string, input: UpdateContactStatusDto, by: Performer) {
    return runInContext(this.prisma, PLATFORM, async (tx) => {
      const before = await tx.contactMessage.findUnique({ where: { id } });
      if (!before) throw new NotFoundException('Message not found.');
      const after = await tx.contactMessage.update({
        where: { id },
        data: {
          status: input.status,
          handledAt: input.status === 'closed' ? new Date() : null,
          handledById: input.status === 'closed' ? by.userId : null,
        },
      });
      if (before.status !== after.status) {
        await this.audit.recordBy(tx, by, {
          entityType: 'contact_message',
          entityId: id,
          action: 'update',
          summary: `Marked a contact message as ${after.status === 'closed' ? 'closed' : 'open'}`,
          before: { status: before.status },
          after: { status: after.status },
        });
      }
      return contactView(after);
    });
  }
}
