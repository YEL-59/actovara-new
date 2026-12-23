import { LegalPage } from '@/components/legal/LegalPage';

export const metadata = { title: 'Privacy notice' };

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy notice">
      <p>[Company legal name] (&quot;we&quot;) operates Actovara. This notice explains what personal data we collect when you use the service.</p>
      <p><strong className="text-ink">Data we collect:</strong> your name, work email address, role, and the property and compliance records you enter.</p>
      <p><strong className="text-ink">Why we use it:</strong> to run your account, send certificate and action reminders you have not turned off, and keep an audit record of changes.</p>
      <p><strong className="text-ink">Retention:</strong> [retention period to be confirmed].</p>
      <p><strong className="text-ink">Your rights:</strong> you can ask to see, correct or delete your data. Contact us at [support email].</p>
    </LegalPage>
  );
}
