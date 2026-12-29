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
  contactTopics: string[];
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

/** Topics offered on the Contact form until the platform admin changes them. */
export const DEFAULT_CONTACT_TOPICS = [
  'Cannot sign in or reset my password',
  'A share or action link does not work',
  'Question about my property records',
  'Billing or plan',
  'Something else',
];

/** Shown until the platform admin fills in the CMS. The bracketed parts are placeholders, not final wording. */
export const DEFAULT_SITE: SiteContent = {
  // Sample details only (reserved example addresses). Replace them in the Website content screen.
  companyName: 'Sample Actovara Ltd',
  registeredAddress: '10 Example Street, London EC1A 1AA',
  supportEmail: 'support@example.com',
  phone: '+44 20 0000 0000',
  footerText: 'Sample footer text for review.',
  logoUrl: null,
  authBadge: 'UK Property Compliance Platform',
  authHeadline: 'Stay ahead of every *statutory duty* across your portfolio.',
  authIntro: 'Centralise certificates, spot upcoming renewals early, and keep an audit-ready trail from inspection to sign-off.',
  authHighlights: [
    'Live portfolio RAG status across gas, electrical, fire & EPC duties',
    'Versioned certificate register with automated 60 / 30 / 7-day reminders',
    'Full remediation action tracking with evidence & verification sign-off',
  ],
  authFooterLine: 'Audit-ready compliance tracking for landlords, letting agents & property managers.',
  contactTopics: DEFAULT_CONTACT_TOPICS,
};

/** Sample wording used until the approved text is saved in the Website content screen. Every page starts with SAMPLE_NOTE. */
export const SAMPLE_NOTE = 'Sample text for review. Replace it with the approved wording in the Website content screen before go-live.';

export const DEFAULT_LEGAL_PAGES: Record<LegalSlug, LegalPageContent> = {
  privacy: {
    slug: 'privacy',
    title: 'Privacy notice',
    body: `${SAMPLE_NOTE}

Who we are: Actovara helps landlords, letting agents and property managers track property compliance certificates, renewals and remedial actions. The company named in the footer is the data controller.

What we collect: your name, work email address, job role and the property and compliance records you enter. We also keep a record of sign-in times and the changes made to records, so that every action can be traced.

Why we use it: to run your account, to send certificate and action reminders that you have not turned off, to share records with people you invite, and to keep the audit trail that inspections need.

Who we share it with: your organisation's administrators and the people you invite to a share link. We use trusted suppliers for hosting and email, under written agreements. We do not sell personal data.

How long we keep it: while your account is active, plus the retention period agreed in your contract. Sample period: 6 years after a property record is archived.

Your rights: you can ask to see, correct or delete your personal data. Contact us using the details on the Contact page. We will reply within one month.

Security: data is encrypted in transit and stored on servers in the United Kingdom. Passwords are never stored in readable form.`,
  },
  terms: {
    slug: 'terms',
    title: 'Terms of use',
    body: `${SAMPLE_NOTE}

Who these terms cover: the organisation that holds an Actovara subscription, and every user it invites to the service.

Accounts: keep your sign-in details private and do not share them. Your organisation's administrator decides who has access and can remove access at any time.

Your content: you are responsible for the accuracy of the records you enter and for having the right to share any documents you upload.

Share links and outside contacts: a share link gives read-only access, or the access you choose, until its expiry date. You can withdraw a link at any time.

Acceptable use: do not use the service to store unlawful content, to attempt to access another organisation's data, or to interfere with the service.

Availability: we aim to keep the service available at all times, but planned maintenance may cause short interruptions. We will tell you in advance when we can.

Liability: the service is a tool to support compliance work. It does not replace the advice of a qualified engineer or your legal adviser. Liability limits will be set out in the signed contract.

Governing law: the laws of England and Wales. Sample wording until the contract is agreed.`,
  },
  cookies: {
    slug: 'cookies',
    title: 'Cookie notice',
    body: `${SAMPLE_NOTE}

What cookies are: small files a website stores on your device. We use them only where they are needed.

Essential cookies: these keep you signed in and protect the service against misuse. They cannot be switched off while you use the service.

Sign-in persistence: if you tick Remember me when you sign in, your session is kept on this device. Leave the box unticked on a shared computer.

Analytics and marketing: Actovara does not use marketing cookies. Any analytics cookies will be listed here, with their purpose and retention, before they are switched on.

Managing cookies: you can delete cookies in your browser settings. Deleting the essential cookies will sign you out.`,
  },
  contact: {
    slug: 'contact',
    title: 'Contact us',
    body: `${SAMPLE_NOTE}

Send us a message using the form. A member of the support team will reply within two working days.

For account access problems, sign in first and use the Support page. Do not send passwords by email or in the message.`,
  },
  support: {
    slug: 'support',
    title: 'Support',
    body: `${SAMPLE_NOTE}

Cannot sign in? Use the Forgot password link on the sign-in page. Reset emails arrive within a few minutes. Check your spam folder if you do not see one.

Link not working? Ask the sender for a new link. Share and action links expire, or the person who sent them can withdraw them.

Still stuck? Send us a message from the Contact page with a short description of the problem. Do not include your password.`,
  },
};

export function defaultPublicSite(): PublicSiteData {
  return { site: DEFAULT_SITE, legalPages: LEGAL_SLUGS.map((s) => DEFAULT_LEGAL_PAGES[s]) };
}
