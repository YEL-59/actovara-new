'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { homeFor } from '@/components/layout/nav';
import { useSession } from '@/lib/session-mock';

/**
 * Entry point. Checks the session before anything else is shown, then goes straight to
 * the sign-in page (signed out) or the user's home page (signed in). The dashboard shell
 * is never drawn for a signed-out visitor.
 */
export default function HomePage() {
  const router = useRouter();
  const { ready, user } = useSession();

  useEffect(() => {
    if (!ready) return;
    router.replace(user ? homeFor(user.role) : '/login');
  }, [ready, user, router]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas" role="status" aria-live="polite">
      <p className="text-sm font-medium text-ink-muted">Loading Actovara…</p>
    </div>
  );
}
