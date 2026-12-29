import { AuthAside } from '@/components/auth/AuthAside';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-canvas lg:grid lg:grid-cols-[minmax(0,58%)_minmax(0,1fr)]">
      <a
        href="#auth-main"
        className="focus-ring sr-only z-50 rounded-lg bg-surface px-4 py-2 font-semibold text-brand-700 focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        Skip to form
      </a>

      <AuthAside />

      {/* -ml-px: the light side overlaps the panel edge by 1px, hiding an anti-aliasing seam. */}
      <main id="auth-main" tabIndex={-1} className="relative isolate -ml-px flex flex-1 items-center justify-center overflow-hidden px-4 py-8 outline-none sm:px-6 lg:px-12">
        {/* Right-hand background from the design: light wash, soft blue shapes and a dot grid. */}
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-br from-[#f4f8fe] via-[#eaf1fc] to-[#dbe7fb]">
          <div className="absolute -right-24 -top-24 h-72 w-72 rounded-full bg-[#60a5fa]/20 blur-3xl" />
          <div className="absolute -bottom-32 -right-16 h-80 w-80 rounded-full bg-[#2563eb]/15 blur-3xl" />
          <div className="absolute right-8 top-10 h-40 w-64 bg-[radial-gradient(circle,#93b4e6_1.6px,transparent_1.8px)] bg-[length:16px_16px] opacity-70 max-lg:hidden" />
        </div>
        <div className="page-enter w-full max-w-[540px]">{children}</div>
      </main>
    </div>
  );
}
