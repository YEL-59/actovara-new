import { LegalPage } from '@/components/legal/LegalPage';

export const metadata = { title: 'Terms of use' };

export default function TermsPage() {
  return (
    <LegalPage title="Terms of use">
      <p>These terms govern your use of Actovara, provided by [Company legal name].</p>
      <p><strong className="text-ink">Accounts:</strong> keep your sign-in details private. Your organisation&apos;s administrator manages who has access.</p>
      <p><strong className="text-ink">Your content:</strong> you are responsible for the accuracy of the records you enter.</p>
      <p><strong className="text-ink">Liability and governing law:</strong> [to be confirmed by the client&apos;s legal advisers].</p>
    </LegalPage>
  );
}
