import { safeError } from './email.service';
import { EmailData, EmailKind, renderEmail } from './templates';
import { createTransport, PermanentEmailError, SmtpTransport, TestTransport } from './transport';

const url = 'https://app.actovara.example/x?token=abc';
const samples: { [K in EmailKind]: EmailData[K] } = {
  invite: { name: 'Ann', organisationName: 'Demo', url },
  password_reset: { name: 'Ann', url },
  action_external: { contactName: 'Bo', organisationName: 'Demo', reference: 'ACT-1', title: 'Fix door', propertyName: 'Elm', message: 'Please', expiresOn: '1 Jan 2027', url },
  action_assigned: { name: 'Ann', reference: 'ACT-1', title: 'Fix door', propertyName: 'Elm', dueDate: '1 Jan 2027', url },
  action_overdue: { name: 'Ann', reference: 'ACT-1', title: 'Fix door', propertyName: 'Elm', dueDate: '1 Jan 2027', url },
  cert_expiry: { name: 'Ann', documentType: 'Gas Safety Certificate', propertyName: 'Elm', expiryDate: '1 Jan 2027', days: 30, url },
};

describe('email templates', () => {
  it.each(Object.keys(samples) as EmailKind[])('%s has a subject, plain text and HTML with the link', (kind) => {
    const email = renderEmail(kind, samples[kind] as never);
    expect(email.subject.length).toBeGreaterThan(5);
    expect(email.text).toContain(url);
    expect(email.text).not.toContain('<');
    expect(email.html).toContain('<a href=');
    expect(`${email.subject} ${email.text}`).not.toMatch(/\bcompliant\b/i);
  });

  it('escapes HTML and keeps the subject on one line', () => {
    const email = renderEmail('invite', { name: '<script>x</script>', organisationName: 'A\r\nBcc: evil@x.test', url });
    expect(email.html).not.toContain('<script>');
    expect(email.subject).not.toMatch(/[\r\n]/);
  });

  it('refuses a link that is not http', () => {
    expect(() => renderEmail('password_reset', { name: 'a', url: 'javascript:alert(1)' })).toThrow();
  });
});

describe('email transport', () => {
  it('keeps messages in test mode', async () => {
    const transport = createTransport({ nodeEnv: 'development' }) as TestTransport;
    await transport.send({ to: 'a@x.test', subject: 's', text: 't', html: 'h' });
    expect(transport.outbox).toHaveLength(1);
  });

  it('uses the SMTP server when one is configured, in any environment', () => {
    const smtp = { host: '127.0.0.1', port: 1025, secure: false, from: 'Actovara <no-reply@actovara.test>' };
    expect(createTransport({ nodeEnv: 'production', smtp })).toBeInstanceOf(SmtpTransport);
    expect(createTransport({ nodeEnv: 'development', smtp })).toBeInstanceOf(SmtpTransport);
  });

  it('refuses to pretend in production', async () => {
    await expect(createTransport({ nodeEnv: 'production' }).send({ to: 'a@x.test', subject: 's', text: 't', html: 'h' })).rejects.toThrow(PermanentEmailError);
  });

  it('removes links from stored errors', () => {
    expect(safeError(new Error(`rejected ${url} now`))).toBe('rejected [link] now');
  });
});
