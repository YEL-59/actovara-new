import type { Metadata } from 'next';
import { UnsubscribePanel } from '@/components/sharing/UnsubscribePanel';

/** Reached from a reminder email. No sign-in; the token must not leak. */
export const metadata: Metadata = {
  title: 'Stop reminder emails',
  robots: { index: false, follow: false, nocache: true },
  referrer: 'no-referrer',
};

export default async function UnsubscribePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <UnsubscribePanel token={decodeURIComponent(token)} />;
}
