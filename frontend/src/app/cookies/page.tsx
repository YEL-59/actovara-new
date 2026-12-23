import { LegalPage } from '@/components/legal/LegalPage';

export const metadata = { title: 'Cookie notice' };

export default function CookiesPage() {
  return (
    <LegalPage title="Cookie notice">
      <p>Actovara uses cookies that are needed to keep you signed in and to keep the service secure.</p>
      <p><strong className="text-ink">Essential cookies:</strong> session and sign-in cookies. These cannot be turned off while you use the service.</p>
      <p><strong className="text-ink">Other cookies:</strong> [list any analytics or other cookies, to be confirmed].</p>
      <p><strong className="text-ink">Remember me:</strong> if you tick this on sign-in, your session is kept on this device.</p>
    </LegalPage>
  );
}
