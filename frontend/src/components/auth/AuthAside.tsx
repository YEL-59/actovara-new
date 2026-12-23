'use client';

import { CheckCircle2, ShieldCheck } from 'lucide-react';
import { Logo } from '@/components/layout/Logo';
import { usePublicSite } from '@/lib/hooks/usePublicSite';

/** The dark panel beside the sign-in form. Its text and logo come from the website content (CMS). */
export function AuthAside() {
  const { site } = usePublicSite();
  const logo = site.logoUrl ? (
    // The logo comes from the platform admin's upload, so a plain img is used.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={site.logoUrl} alt={site.companyName || 'Company logo'} className="h-10 w-auto" />
  ) : null;

  return (
    <aside className="flex flex-col justify-between bg-sidebar px-5 py-5 text-white sm:px-8 sm:py-6 lg:px-12 lg:py-12">
      <div className="flex items-center justify-between gap-4 lg:block">
        {logo ?? <Logo tone="light" size="sm" className="lg:hidden" />}
        {!logo && <Logo variant="full" tone="light" size="lg" className="hidden lg:inline-flex" />}
        <span className="inline-flex items-center gap-1.5 rounded-full bg-sidebar-hover px-3 py-1 text-xs font-medium text-sidebar-muted lg:hidden">
          <ShieldCheck className="h-3.5 w-3.5 text-gauge-green" aria-hidden />
          {site.authBadge}
        </span>
      </div>

      <div className="hidden lg:my-auto lg:block lg:py-10">
        <p className="inline-flex items-center gap-2 rounded-full bg-sidebar-hover px-3 py-1 text-xs font-semibold uppercase tracking-wider text-sidebar-muted">
          <ShieldCheck className="h-3.5 w-3.5 text-gauge-green" aria-hidden />
          {site.authBadge}
        </p>
        <p className="mt-5 text-[1.85rem] font-bold leading-tight tracking-tight text-white">{site.authHeadline}</p>
        <p className="mt-3 max-w-md text-[15px] leading-relaxed text-sidebar-muted">{site.authIntro}</p>
        <ul className="stagger-children mt-8 space-y-3.5">
          {site.authHighlights.map((item) => (
            <li key={item} className="flex items-start gap-3 text-sm text-white/90">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-gauge-green" aria-hidden />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </div>

      <p className="hidden text-xs text-sidebar-muted lg:block">{site.authFooterLine}</p>
    </aside>
  );
}
