'use client';

import Link from 'next/link';
import { ArrowLeft, ArrowRight, ShieldCheck } from 'lucide-react';
import { Logo } from '@/components/layout/Logo';
import { Alert, LoadingRegion, Skeleton } from '@/components/ui';
import { RiverParticles } from '@/components/ui/RiverParticles';
import { paragraphs, usePublicSiteState } from '@/lib/hooks/usePublicSite';
import { DEFAULT_LEGAL_PAGES, LegalSlug, SAMPLE_NOTE, SiteContent } from '@/lib/site-content';
import { SiteFooter } from './SiteFooter';

export const LEGAL_NAV: { href: string; label: string; slug: LegalSlug }[] = [
  { href: '/privacy', label: 'Privacy', slug: 'privacy' },
  { href: '/terms', label: 'Terms', slug: 'terms' },
  { href: '/cookies', label: 'Cookies', slug: 'cookies' },
  { href: '/contact', label: 'Contact', slug: 'contact' },
  { href: '/support', label: 'Support', slug: 'support' },
];

/** A short line with no full stop is treated as a section heading (the CMS stores plain text). */
export function isHeading(text: string, index: number): boolean {
  return index > 0 && text.length <= 70 && !/[.!?:]$/.test(text) && !text.includes('\n');
}

/** Body text split into paragraphs, with the sample-wording note removed (it is shown as an alert instead). */
export function bodyBlocks(body: string): string[] {
  return paragraphs(body).filter((b) => b !== SAMPLE_NOTE);
}

/** Pages built from the website content share one look: the navy hero, the white card and the footer. */
export function LegalShell({
  site,
  title,
  activeSlug,
  children,
  backLink = true,
}: {
  site: SiteContent;
  title: string;
  activeSlug: LegalSlug;
  children: React.ReactNode;
  backLink?: boolean;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-[#eef4fd] bg-gradient-to-br from-[#f4f8fe] via-[#eaf1fc] to-[#dbe7fb]">
      <section className="relative isolate overflow-hidden bg-[#031839] text-white">
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
          <div className="absolute inset-0 bg-[radial-gradient(120%_90%_at_15%_100%,#0b2d6e_0%,#05193e_50%,#031839_100%)]" />
          <div className="absolute -bottom-40 left-0 h-[360px] w-[60%] rounded-full bg-[#1d4ed8]/20 blur-3xl" />
          <svg className="absolute inset-0 h-full w-full" viewBox="0 0 1000 400" preserveAspectRatio="none">
            <defs>
              <linearGradient id="legal-band" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stopColor="#fe9406" />
                <stop offset="1" stopColor="#2563eb" stopOpacity="0.6" />
              </linearGradient>
            </defs>
            <path d="M880 0 C 860 120, 1000 160, 1000 260 L 1000 400 L 960 400 C 960 270, 830 200, 840 0 Z" fill="url(#legal-band)" opacity="0.9" />
          </svg>
          <RiverParticles minLeft={84} maxLeft={98} count={14} />
        </div>

        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 pt-5 sm:px-6">
          <Link href="/login" aria-label="Back to sign in" className="focus-ring inline-flex items-center rounded-md">
            {site.logoUrl ? (
              // The logo comes from the platform admin's upload, so a plain img is used.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={site.logoUrl} alt={site.companyName || 'Company logo'} className="h-8 w-auto" />
            ) : (
              <Logo tone="light" size="sm" />
            )}
          </Link>
          <Link
            href="/login"
            className="focus-ring inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-gradient-to-r from-[#fe5c00] to-[#fec414] px-5 text-sm font-semibold text-white shadow-[0_10px_24px_-10px_rgba(254,92,0,0.6)] hover:brightness-105"
          >
            Sign in
            <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>

        <div className="mx-auto max-w-7xl px-4 pb-24 pt-14 sm:px-6 sm:pb-28 sm:pt-20">
          <p className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-4 py-1.5 text-xs font-semibold uppercase tracking-wider text-[#7dd3fc]">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
            Legal and support
          </p>
          <h1 className="mt-5 text-4xl font-bold leading-tight tracking-tight sm:text-5xl">{title}</h1>
        </div>
      </section>

      <main className="relative z-10 mx-auto -mt-16 w-full max-w-7xl flex-1 space-y-6 px-4 pb-12 sm:-mt-20 sm:px-6">
        {children}

        <nav aria-label="Legal and support" className="flex flex-wrap justify-center gap-2 pt-2">
          {LEGAL_NAV.map((item) => {
            const active = item.slug === activeSlug;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={
                  active
                    ? 'focus-ring inline-flex min-h-[40px] items-center rounded-full bg-[#031839] px-4 text-sm font-semibold text-white shadow-sm'
                    : 'focus-ring inline-flex min-h-[40px] items-center rounded-full border border-white bg-white px-4 text-sm font-semibold text-[#00083d] shadow-sm hover:text-[#1d4ed8]'
                }
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        {backLink && (
          <div className="flex justify-center">
            <Link href="/login" className="focus-ring inline-flex min-h-[44px] items-center gap-2 rounded-md text-sm font-semibold text-[#1d4ed8] hover:text-[#1e40af]">
              <ArrowLeft className="h-4 w-4" aria-hidden />
              Back to sign in
            </Link>
          </div>
        )}
      </main>

      <div className="border-t border-white/70 bg-white/60">
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
          <SiteFooter />
        </div>
      </div>
    </div>
  );
}

/** A legal or support page, filled from the website content. Falls back to the defaults until the CMS has data. */
/** Shown while the saved page content loads, so the sample wording never flashes on screen. */
export function LegalLoading() {
  return (
    <div className="flex min-h-screen flex-col bg-[#eef4fd]">
      <div className="h-72 bg-[#031839]" />
      <div className="mx-auto -mt-16 w-full max-w-7xl px-4 sm:px-6">
        <LoadingRegion label="Loading page">
          <div className="space-y-4 rounded-2xl border border-white bg-white p-8 shadow-[0_24px_60px_-24px_rgba(15,34,61,0.35)]">
            <Skeleton className="h-8 w-1/3" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-5/6" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        </LoadingRegion>
      </div>
    </div>
  );
}

export function LegalPageView({ slug }: { slug: LegalSlug }) {
  const { site, legalPages, ready } = usePublicSiteState();
  if (!ready) return <LegalLoading />;
  const page = legalPages.find((p) => p.slug === slug) ?? DEFAULT_LEGAL_PAGES[slug];
  // Sample wording is flagged until the approved text replaces it.
  const isSample = page.body.includes(SAMPLE_NOTE);
  const blocks = bodyBlocks(page.body);

  return (
    <LegalShell site={site} title={page.title} activeSlug={slug}>
      {isSample && (
        <Alert tone="info" title="Sample content">
          This page shows sample wording for review. It will be replaced with the approved text before go-live.
        </Alert>
      )}
      <article className="rounded-2xl border border-white bg-white p-6 shadow-[0_24px_60px_-24px_rgba(15,34,61,0.35)] sm:p-10">
        <div className="space-y-5 text-[15px] leading-7 text-[#4b5b7a] md:columns-2 md:gap-12">
          {blocks.map((block, i) =>
            isHeading(block, i) ? (
              <h2 key={i} className="border-l-4 border-[#fe9406] pl-3 pt-3 text-lg font-semibold text-[#00083d] first:pt-0">
                {block}
              </h2>
            ) : (
              <p key={i}>{block}</p>
            ),
          )}
        </div>
      </article>
    </LegalShell>
  );
}
