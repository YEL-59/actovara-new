/** Website content shape (matches backend site-content views) and the defaults shown until the CMS has data. */

export type LegalSlug = 'privacy' | 'terms' | 'cookies' | 'contact' | 'support';
export const LEGAL_SLUGS: LegalSlug[] = ['privacy', 'terms', 'cookies', 'contact', 'support'];

export interface SiteContent {
  companyName: string;
  registeredAddress: string;
  supportEmail: string;
  phone: string;
  footerText: string;
  logoUrl: string | null;
  authBadge: string;
  authHeadline: string;
  authIntro: string;
  authHighlights: string[];
  authFooterLine: string;
  updatedAt?: string;
}

export interface LegalPageContent {
  slug: LegalSlug;
  title: string;
  body: string;
  updatedAt?: string;
}

export interface PublicSiteData {
  site: SiteContent;
  legalPages: LegalPageContent[];
}

/** Shown until the platform admin fills in the CMS. The bracketed parts are placeholders, not final wording. */
export const DEFAULT_SITE: SiteContent = {
  companyName: '',
  registeredAddress: '',
  supportEmail: '',
  phone: '',
  footerText: '',
  logoUrl: null,
  authBadge: 'UK Property Compliance Platform',
  authHeadline: 'Stay ahead of every statutory duty across your portfolio.',
  authIntro: 'Centralise certificates, spot upcoming renewals early, and keep an audit-ready trail from inspection to sign-off.',
  authHighlights: [
    'Live portfolio RAG status across gas, electrical, fire & EPC duties',
    'Versioned certificate register with automated 60 / 30 / 7-day reminders',
    'Full remediation action tracking with evidence & verification sign-off',
  ],
  authFooterLine: 'Audit-ready compliance tracking for landlords, letting agents & property managers.',
};

export const DEFAULT_LEGAL_PAGES: Record<LegalSlug, LegalPageContent> = {
  privacy: {
    slug: 'privacy',
    title: 'Privacy notice',
    body: '[Company legal name] operates Actovara. This notice explains what personal data we collect when you use the service.\n\nData we collect: your name, work email address, role, and the property and compliance records you enter.\n\nWhy we use it: to run your account, send certificate and action reminders you have not turned off, and keep an audit record of changes.\n\nRetention: [retention period to be confirmed].\n\nYour rights: you can ask to see, correct or delete your data. Contact us at [support email].',
  },
  terms: {
    slug: 'terms',
    title: 'Terms of use',
    body: 'These terms govern your use of Actovara, provided by [Company legal name].\n\nAccounts: keep your sign-in details private. Your organisation\'s administrator manages who has access.\n\nYour content: you are responsible for the accuracy of the records you enter.\n\nLiability and governing law: [to be confirmed by the client\'s legal advisers].',
  },
  cookies: {
    slug: 'cookies',
    title: 'Cookie notice',
    body: 'Actovara uses cookies that are needed to keep you signed in and to keep the service secure.\n\nEssential cookies: session and sign-in cookies. These cannot be turned off while you use the service.\n\nOther cookies: [list any analytics or other cookies, to be confirmed].\n\nRemember me: if you tick this on sign-in, your session is kept on this device.',
  },
  contact: {
    slug: 'contact',
    title: 'Contact us',
    body: 'Company: [Company legal name]\n\nAddress: [Registered address]\n\nEmail: [support email]\n\nPhone: [phone number]\n\nFor account access problems, sign in first and use the Support page. Do not send passwords by email.',
  },
  support: {
    slug: 'support',
    title: 'Support',
    body: 'Cannot sign in? Use the forgot password link. If that does not help, contact your organisation\'s administrator.\n\nLink not working? Ask the sender for a new link. Links expire or are withdrawn by the property manager.\n\nStill stuck? Email [support email] with a short description. Do not include your password.',
  },
};

export function defaultPublicSite(): PublicSiteData {
  return { site: DEFAULT_SITE, legalPages: LEGAL_SLUGS.map((s) => DEFAULT_LEGAL_PAGES[s]) };
}
