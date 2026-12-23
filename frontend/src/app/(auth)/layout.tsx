import { AuthAside } from '@/components/auth/AuthAside';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-canvas lg:grid lg:grid-cols-[minmax(380px,42%)_1fr]">
      <a
        href="#auth-main"
        className="focus-ring sr-only z-50 rounded-lg bg-surface px-4 py-2 font-semibold text-brand-700 focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        Skip to form
      </a>

      <AuthAside />

      <main id="auth-main" tabIndex={-1} className="flex flex-1 items-center justify-center px-4 py-8 outline-none sm:px-6 lg:px-12">
        <div className="page-enter w-full max-w-[440px]">{children}</div>
      </main>
    </div>
  );
}
