'use client';

import Image from 'next/image';
import { BarChart3, CalendarClock, CheckCircle2, ShieldCheck } from 'lucide-react';
import { Logo } from '@/components/layout/Logo';
import { RiverParticles } from '@/components/ui/RiverParticles';
import { usePublicSiteState } from '@/lib/hooks/usePublicSite';

/**
 * Splits CMS headline text on *asterisks* so a phrase can be highlighted in orange,
 * for example "Stay ahead of every *statutory duty* across your portfolio."
 */
function renderHeadline(text: string) {
  return text.split(/\*([^*]+)\*/).map((part, i) =>
    i % 2 === 1 ? (
      <span key={i} className="text-[#ff9a04]">
        {part}
      </span>
    ) : (
      <span key={i}>{part}</span>
    ),
  );
}

const HIGHLIGHT_ICONS = [BarChart3, CalendarClock, CheckCircle2];

/**
 * The dark brand panel beside the sign-in form. Text and logo come from the website content (CMS).
 * The orange swoosh, glow and illustration are design artwork, not CMS content.
 */
export function AuthAside() {
  const { site, ready } = usePublicSiteState();
  const logo = site.logoUrl ? (
    // The logo comes from the platform admin's upload, so a plain img is used.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={site.logoUrl} alt={site.companyName || 'Company logo'} className="h-12 w-auto" />
  ) : null;

  return (
    <aside className="relative isolate flex flex-col justify-between overflow-hidden bg-[#031839] px-5 py-5 text-white sm:px-8 sm:py-6 lg:px-12 lg:py-12">
      {/* Background: navy gradient, blue glow and the orange swoosh from the design. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute inset-0 bg-[radial-gradient(120%_80%_at_20%_100%,#0b2d6e_0%,#05193e_45%,#031839_100%)]" />
        <div className="absolute -bottom-32 left-10 h-[420px] w-[70%] rounded-full bg-[#1d4ed8]/20 blur-3xl" />
        {/* Navy panel, a thin orange band on its right edge, then a light area as in the design. */}
        <svg className="absolute inset-0 h-full w-full max-lg:hidden" viewBox="0 0 1000 900" preserveAspectRatio="none">
          <defs>
            <linearGradient id="auth-band" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#fe9406" />
              <stop offset="0.6" stopColor="#fe7a06" stopOpacity="0.85" />
              <stop offset="1" stopColor="#2563eb" stopOpacity="0.7" />
            </linearGradient>
            <linearGradient id="auth-light" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#f4f8fe" />
              <stop offset="1" stopColor="#dbe7fb" />
            </linearGradient>
          </defs>
          <path d="M1000 0 L 1000 900 L 830 900 C 800 560, 930 330, 955 0 Z" fill="url(#auth-light)" />
          <path d="M880 0 C 880 260, 712 520, 738 900 L 826 900 C 800 560, 960 300, 962 0 Z" fill="url(#auth-band)" />
        </svg>
        <RiverParticles className="max-lg:hidden" minLeft={74} maxLeft={97} />
      </div>

      <div className="flex items-center justify-between gap-4 lg:block">
        {logo ?? <Logo tone="light" size="sm" className="lg:hidden" />}
        {!logo && <Logo variant="full" tone="light" size="lg" className="hidden lg:inline-flex" />}
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-white/80 lg:hidden">
          <ShieldCheck className="h-3.5 w-3.5 text-gauge-green" aria-hidden />
          {site.authBadge}
        </span>
      </div>

      {/* The text waits for the saved content, so default wording never flashes before the admin's text. */}
      <div className={`relative hidden lg:my-auto lg:block lg:py-8 ${ready ? '' : 'invisible'}`}>
        <p className="max-w-[30rem] text-[2.6rem] font-bold leading-[1.12] tracking-tight text-white">{renderHeadline(site.authHeadline)}</p>
        <p className="mt-5 max-w-lg text-[17px] leading-relaxed text-[#b6c7e6]">{site.authIntro}</p>

        <ul className="mt-9 space-y-5">
          {site.authHighlights.map((item, i) => {
            const Icon = HIGHLIGHT_ICONS[i % HIGHLIGHT_ICONS.length];
            return (
              <li key={item} className="flex items-center gap-4 text-[15px] leading-snug text-white/95">
                <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#0f2f6e]/80 ring-1 ring-[#2f6fd6]/30">
                  <Icon className="h-6 w-6 text-[#38bdf8]" aria-hidden />
                </span>
                <span className="max-w-[24rem]">{item}</span>
              </li>
            );
          })}
        </ul>

        <Image
          src="/images/hero/auth-illustration.png"
          alt=""
          width={320}
          height={370}
          priority
          className="pointer-events-none absolute -right-6 top-1/2 hidden w-[300px] -translate-y-1/2 select-none xl:block"
        />
      </div>

      <div className="hidden lg:block">
        <p className="inline-flex max-w-[36rem] items-center gap-5 rounded-full border border-white/10 bg-white/[0.04] px-7 py-5 text-[15px] leading-snug text-[#c3d3ee]">
          <ShieldCheck className="h-7 w-7 shrink-0 text-[#38bdf8]" aria-hidden />
          <span className="h-8 w-px shrink-0 bg-white/15" aria-hidden />
          <span>{site.authFooterLine}</span>
        </p>
      </div>
    </aside>
  );
}
