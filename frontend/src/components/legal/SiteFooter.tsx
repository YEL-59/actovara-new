'use client';

import Link from 'next/link';
import { usePublicSiteState } from '@/lib/hooks/usePublicSite';

/** Footer built from the website content: company details, contact and legal links. Empty fields are left out. */
export function SiteFooter() {
  const { site, ready } = usePublicSiteState();
  // Company details are not shown until the saved content has loaded, so no sample details flash on screen.
  if (!ready) return null;
  const lines = [site.companyName, site.registeredAddress, site.phone, site.supportEmail].filter(Boolean);

  return (
    <footer className="border-t border-line pt-5 text-center text-meta text-ink-subtle">
      {lines.length > 0 && <p className="space-x-2">{lines.map((line, i) => <span key={i}>{line}</span>)}</p>}
      {site.footerText && <p className="mt-1">{site.footerText}</p>}
      <p className="mt-2 space-x-3">
        <Link href="/privacy" className="focus-ring rounded-md underline underline-offset-2 hover:text-ink">Privacy</Link>
        <Link href="/terms" className="focus-ring rounded-md underline underline-offset-2 hover:text-ink">Terms</Link>
        <Link href="/cookies" className="focus-ring rounded-md underline underline-offset-2 hover:text-ink">Cookies</Link>
        <Link href="/support" className="focus-ring rounded-md underline underline-offset-2 hover:text-ink">Support</Link>
      </p>
    </footer>
  );
}
