'use client';

import Link from 'next/link';
import { Logo } from '@/components/layout/Logo';
import { Alert } from '@/components/ui';
import { paragraphs, usePublicSite } from '@/lib/hooks/usePublicSite';
import { DEFAULT_LEGAL_PAGES, LegalSlug } from '@/lib/site-content';
import { SiteFooter } from './SiteFooter';

const NAV: { href: string; label: string }[] = [
  { href: '/privacy', label: 'Privacy' },
  { href: '/terms', label: 'Terms' },
  { href: '/cookies', label: 'Cookies' },
  { href: '/contact', label: 'Contact' },
  { href: '/support', label: 'Support' },
  { href: '/login', label: 'Sign in' },
];

/** A legal or support page, filled from the website content. Falls back to the defaults until the CMS has data. */
export function LegalPageView({ slug }: { slug: LegalSlug }) {
  const { site, legalPages } = usePublicSite();
  const page = legalPages.find((p) => p.slug === slug) ?? DEFAULT_LEGAL_PAGES[slug];
  // A page with bracketed placeholders is still a draft, so say so.
  const isDraft = /\[[^\]]+\]/.test(page.body);

  return (
    <main className="flex min-h-screen flex-col items-center bg-canvas px-4 py-10">
      <div className="w-full max-w-2xl space-y-6">
        <div className="flex justify-center">
          {site.logoUrl ? (
            // The logo comes from the platform admin's upload, so a plain img is used.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={site.logoUrl} alt={site.companyName || 'Company logo'} className="h-12 w-auto" />
          ) : (
            <Logo tone="dark" />
          )}
        </div>

        {isDraft && (
          <Alert tone="info" title="Draft placeholder">
            This page is not final. Some details are still being confirmed.
          </Alert>
        )}

        <article className="space-y-4 rounded-xl border border-line bg-surface p-6 shadow-card sm:p-8">
          <h1 className="text-2xl font-bold text-ink">{page.title}</h1>
          <div className="space-y-3 text-[15px] leading-relaxed text-ink-muted">
            {paragraphs(page.body).map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </div>
        </article>

        <nav aria-label="Legal and support" className="flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm">
          {NAV.map((item) => (
            <Link key={item.href} href={item.href} className="focus-ring rounded-md font-semibold text-brand-600 underline underline-offset-2">
              {item.label}
            </Link>
          ))}
        </nav>

        <SiteFooter />
      </div>
    </main>
  );
}
