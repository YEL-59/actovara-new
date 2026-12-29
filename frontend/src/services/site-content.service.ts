import { http } from './api';
import { API_URL, USE_MOCKS } from './config';
import type { ApiEnvelope } from '@/types/domain';
import { defaultPublicSite, DEFAULT_LEGAL_PAGES, LegalPageContent, LegalSlug, PublicSiteData, SiteContent } from '@/lib/site-content';

/** The logo URL from the API is relative to the API host, so make it absolute for the web app. */
const API_ORIGIN = API_URL.replace(/\/api\/?$/, '');
const absoluteLogo = (url: string | null): string | null => (url && url.startsWith('/') ? `${API_ORIGIN}${url}` : url);
const withLogo = <T extends { site: SiteContent }>(data: T): T => ({ ...data, site: { ...data.site, logoUrl: absoluteLogo(data.site.logoUrl) } });

export interface SiteContentInput {
  companyName?: string;
  registeredAddress?: string;
  supportEmail?: string;
  phone?: string;
  footerText?: string;
  authBadge?: string;
  authHeadline?: string;
  authIntro?: string;
  authHighlights?: string[];
  authFooterLine?: string;
  contactTopics?: string[];
}

export interface AdminSiteData extends PublicSiteData {
  site: SiteContent & { hasLogo: boolean };
}

/** Mock mode keeps edits in memory for the session, so the admin screen can be tried without the API. */
let mockState: AdminSiteData | null = null;
const mockData = (): AdminSiteData => {
  if (!mockState) {
    const base = defaultPublicSite();
    mockState = { site: { ...base.site, hasLogo: false }, legalPages: base.legalPages };
  }
  return mockState;
};
const ok = <T>(data: T, message = ''): ApiEnvelope<T> => ({ success: true, statusCode: 200, message, data });

export const siteContentService = {
  /** Public content for the sign-in panel, footer and legal pages. Falls back to defaults when unavailable. */
  async publicSite(): Promise<ApiEnvelope<PublicSiteData>> {
    if (!USE_MOCKS) {
      try {
        const res = await http.get<PublicSiteData>('/public/site');
        return { ...res, data: withLogo(res.data) };
      } catch {
        return ok(defaultPublicSite());
      }
    }
    const { site, legalPages } = mockData();
    return ok({ site: { ...site, logoUrl: site.logoUrl }, legalPages });
  },

  async adminSite(): Promise<ApiEnvelope<AdminSiteData>> {
    if (!USE_MOCKS) {
      const res = await http.get<AdminSiteData>('/admin/site');
      return { ...res, data: withLogo(res.data) };
    }
    return Promise.resolve(ok(mockData()));
  },

  updateSite(input: SiteContentInput): Promise<ApiEnvelope<SiteContent>> {
    if (!USE_MOCKS) return http.patch<SiteContent>('/admin/site', input);
    const current = mockData();
    current.site = { ...current.site, ...input };
    return Promise.resolve(ok(current.site, 'Website content saved'));
  },

  uploadLogo(file: File): Promise<ApiEnvelope<SiteContent>> {
    if (!USE_MOCKS) {
      const form = new FormData();
      form.append('file', file);
      return http.upload<SiteContent>('/admin/site/logo', form);
    }
    const current = mockData();
    current.site = { ...current.site, logoUrl: URL.createObjectURL(file), hasLogo: true };
    return Promise.resolve(ok(current.site, 'Logo saved'));
  },

  updateLegalPage(slug: LegalSlug, input: { title: string; body: string }): Promise<ApiEnvelope<LegalPageContent>> {
    if (!USE_MOCKS) return http.patch<LegalPageContent>(`/admin/site/legal-pages/${slug}`, input);
    const current = mockData();
    const page = { ...(current.legalPages.find((p) => p.slug === slug) ?? DEFAULT_LEGAL_PAGES[slug]), ...input };
    current.legalPages = current.legalPages.map((p) => (p.slug === slug ? page : p));
    return Promise.resolve(ok(page, 'Page saved'));
  },
};
