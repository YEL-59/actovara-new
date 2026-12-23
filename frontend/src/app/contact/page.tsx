import { LegalPage } from '@/components/legal/LegalPage';

export const metadata = { title: 'Contact' };

export default function ContactPage() {
  return (
    <LegalPage title="Contact us">
      <p><strong className="text-ink">Company:</strong> [Company legal name]</p>
      <p><strong className="text-ink">Address:</strong> [Registered address]</p>
      <p><strong className="text-ink">Email:</strong> [support email]</p>
      <p><strong className="text-ink">Phone:</strong> [phone number]</p>
      <p>For account access problems, sign in first and use the Support page. Do not send passwords by email.</p>
    </LegalPage>
  );
}
