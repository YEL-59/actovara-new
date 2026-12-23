import Link from 'next/link';
import { LegalPage } from '@/components/legal/LegalPage';

export const metadata = { title: 'Support' };

export default function SupportPage() {
  return (
    <LegalPage title="Support">
      <p><strong className="text-ink">Cannot sign in?</strong> Use the <Link href="/forgot-password" className="font-semibold text-brand-600 underline">forgot password</Link> link. If that does not help, contact your organisation&apos;s administrator.</p>
      <p><strong className="text-ink">Link not working?</strong> Ask the sender for a new link. Links expire or are withdrawn by the property manager.</p>
      <p><strong className="text-ink">Still stuck?</strong> Email [support email] with a short description. Do not include your password.</p>
    </LegalPage>
  );
}
