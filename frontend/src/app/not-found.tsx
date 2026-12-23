import Link from 'next/link';
import { Logo } from '@/components/layout/Logo';

export const metadata = { title: 'Page not found' };

/** Shown for any address that does not exist. Matches the app's light surfaces and brand colours. */
export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-canvas px-6 py-16 text-center">
      <div className="w-full max-w-md rounded-xl border border-line bg-surface p-10 shadow-card">
        <div className="flex justify-center">
          <Logo variant="horizontal" tone="dark" size="lg" />
        </div>

        <p className="mt-8 text-meta font-semibold uppercase tracking-wide text-brand-600">Error 404</p>
        <h1 className="mt-2 text-h1 text-ink">Page not found</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-ink-muted">
          The page you are looking for has moved, or the link is out of date. Check the address, or go back to your dashboard.
        </p>

        <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:justify-center">
          <Link
            href="/dashboard"
            className="inline-flex items-center justify-center rounded-lg bg-brand-600 px-5 py-2.5 text-[15px] font-semibold text-white transition-colors hover:bg-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2"
          >
            Go to dashboard
          </Link>
          <Link
            href="/login"
            className="inline-flex items-center justify-center rounded-lg border border-line bg-surface px-5 py-2.5 text-[15px] font-semibold text-ink transition-colors hover:bg-table-head focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2"
          >
            Sign in
          </Link>
        </div>
      </div>
      <p className="mt-6 text-meta text-ink-subtle">Actovara · Know. Act. Prove.</p>
    </main>
  );
}
