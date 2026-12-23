import Link from 'next/link';
import { Logo } from '@/components/layout/Logo';
import { Alert } from '@/components/ui';

/**
 * Shared frame for placeholder legal and contact pages.
 * The content is a draft: company name, address and contact details are placeholders until the client supplies them.
 */
export function LegalPage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen flex-col items-center bg-canvas px-4 py-10">
      <div className="w-full max-w-2xl space-y-6">
        <div className="flex justify-center">
          <Logo tone="dark" />
        </div>

        <Alert tone="info" title="Draft placeholder">
          This page is not final legal text. Replace it with the approved wording before real users rely on it.
        </Alert>

        <article className="space-y-4 rounded-xl border border-line bg-surface p-6 shadow-card sm:p-8">
          <h1 className="text-2xl font-bold text-ink">{title}</h1>
          <div className="space-y-3 text-[15px] leading-relaxed text-ink-muted">{children}</div>
        </article>

        <nav aria-label="Legal and support" className="flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm">
          <Link href="/privacy" className="focus-ring rounded-md font-semibold text-brand-600 underline underline-offset-2">Privacy</Link>
          <Link href="/terms" className="focus-ring rounded-md font-semibold text-brand-600 underline underline-offset-2">Terms</Link>
          <Link href="/cookies" className="focus-ring rounded-md font-semibold text-brand-600 underline underline-offset-2">Cookies</Link>
          <Link href="/contact" className="focus-ring rounded-md font-semibold text-brand-600 underline underline-offset-2">Contact</Link>
          <Link href="/support" className="focus-ring rounded-md font-semibold text-brand-600 underline underline-offset-2">Support</Link>
          <Link href="/login" className="focus-ring rounded-md font-semibold text-brand-600 underline underline-offset-2">Sign in</Link>
        </nav>

        <p className="text-center text-meta text-ink-subtle">Actovara · Know. Act. Prove.</p>
      </div>
    </main>
  );
}
