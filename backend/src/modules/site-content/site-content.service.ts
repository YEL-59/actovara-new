import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { DbContext, runInContext } from '../../database/db-context';
import type { LegalPage, SiteSettings } from '../../generated/prisma/client';
import { AuditService, changes, Performer } from '../audit/audit.service';
import { LegalSlug, UpdateLegalPageDto, UpdateSiteDto } from './site-content.dto';

const SITE_ID = 'site';
const PLATFORM: DbContext = { scope: 'platform' };

/** Fields that appear in the audit log. The logo bytes are never logged. */
const AUDITED_SITE_FIELDS = [
  'companyName', 'registeredAddress', 'supportEmail', 'phone', 'footerText',
  'authBadge', 'authHeadline', 'authIntro', 'authHighlights', 'authFooterLine', 'contactTopics',
] as const;

type SiteFields = Pick<SiteSettings, (typeof AUDITED_SITE_FIELDS)[number]>;

function pickSite(row: SiteSettings): SiteFields {
  return {
    companyName: row.companyName,
    registeredAddress: row.registeredAddress,
    supportEmail: row.supportEmail,
    phone: row.phone,
    footerText: row.footerText,
    authBadge: row.authBadge,
    authHeadline: row.authHeadline,
    authIntro: row.authIntro,
    authHighlights: row.authHighlights,
    authFooterLine: row.authFooterLine,
    contactTopics: row.contactTopics,
  };
}

/** What the public site receives. The logo is a URL, never the bytes. */
export function siteView(row: SiteSettings) {
  return {
    companyName: row.companyName,
    registeredAddress: row.registeredAddress,
    supportEmail: row.supportEmail,
    phone: row.phone,
    footerText: row.footerText,
    logoUrl: row.logoBytes ? `/api/public/site/logo?v=${row.updatedAt.getTime()}` : null,
    authBadge: row.authBadge,
    authHeadline: row.authHeadline,
    authIntro: row.authIntro,
    authHighlights: row.authHighlights,
    authFooterLine: row.authFooterLine,
    contactTopics: row.contactTopics,
    updatedAt: row.updatedAt,
  };
}

export function legalPageView(page: LegalPage) {
  return { slug: page.slug, title: page.title, body: page.body, updatedAt: page.updatedAt };
}

@Injectable()
export class SiteContentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Public read. The row-level policy lets anyone read this table; no session is needed. */
  async getPublic() {
    const [site, pages] = await Promise.all([
      this.prisma.siteSettings.findUnique({ where: { id: SITE_ID } }),
      this.prisma.legalPage.findMany({ orderBy: { slug: 'asc' } }),
    ]);
    if (!site) throw new NotFoundException('Site content is not set up.');
    return { site: siteView(site), legalPages: pages.map(legalPageView) };
  }

  async getLogo(): Promise<{ bytes: Buffer; mimeType: string } | null> {
    const row = await this.prisma.siteSettings.findUnique({ where: { id: SITE_ID }, select: { logoBytes: true, logoMimeType: true } });
    if (!row?.logoBytes || !row.logoMimeType) return null;
    return { bytes: Buffer.from(row.logoBytes), mimeType: row.logoMimeType };
  }

  /** Platform-admin read: the same content, plus the list of legal pages. */
  async getAdmin() {
    return runInContext(this.prisma, PLATFORM, async (tx) => {
      const site = await tx.siteSettings.findUnique({ where: { id: SITE_ID } });
      if (!site) throw new NotFoundException('Site content is not set up.');
      const pages = await tx.legalPage.findMany({ orderBy: { slug: 'asc' } });
      return { site: { ...siteView(site), hasLogo: !!site.logoBytes }, legalPages: pages.map(legalPageView) };
    });
  }

  async updateSite(input: UpdateSiteDto, by: Performer) {
    return runInContext(this.prisma, PLATFORM, async (tx) => {
      const before = await tx.siteSettings.findUnique({ where: { id: SITE_ID } });
      if (!before) throw new NotFoundException('Site content is not set up.');
      const after = await tx.siteSettings.update({
        where: { id: SITE_ID },
        data: { ...input, updatedById: by.userId },
      });
      const difference = changes(pickSite(before), pickSite(after));
      if (difference) {
        await this.audit.recordBy(tx, by, {
          entityType: 'site_content',
          entityId: SITE_ID,
          action: 'update',
          summary: 'Updated website content',
          ...difference,
        });
      }
      return siteView(after);
    });
  }

  async setLogo(bytes: Buffer, mimeType: string, by: Performer) {
    return runInContext(this.prisma, PLATFORM, async (tx) => {
      const after = await tx.siteSettings.update({
        where: { id: SITE_ID },
        data: { logoBytes: new Uint8Array(bytes), logoMimeType: mimeType, updatedById: by.userId },
      });
      await this.audit.recordBy(tx, by, {
        entityType: 'site_content',
        entityId: SITE_ID,
        action: 'update',
        summary: 'Changed the logo',
      });
      return siteView(after);
    });
  }

  async updateLegalPage(slug: LegalSlug, input: UpdateLegalPageDto, by: Performer) {
    return runInContext(this.prisma, PLATFORM, async (tx) => {
      const before = await tx.legalPage.findUnique({ where: { slug } });
      if (!before) throw new NotFoundException('Page not found.');
      const after = await tx.legalPage.update({
        where: { slug },
        data: { title: input.title, body: input.body, updatedById: by.userId },
      });
      const difference = changes(
        { title: before.title, body: before.body },
        { title: after.title, body: after.body },
      );
      if (difference) {
        await this.audit.recordBy(tx, by, {
          entityType: 'site_content',
          entityId: slug,
          action: 'update',
          summary: `Updated the ${after.title} page`,
          ...difference,
        });
      }
      return legalPageView(after);
    });
  }
}
