import { randomUUID } from 'node:crypto';
import nodemailer, { type Transporter } from 'nodemailer';
import type { RenderedEmail } from './templates';

export interface OutgoingEmail extends RenderedEmail {
  to: string;
}

export interface EmailTransport {
  send(email: OutgoingEmail): Promise<{ providerMessageId: string }>;
}

export const EMAIL_TRANSPORT = Symbol('EMAIL_TRANSPORT');

/** Trying again cannot help: bad address, refused sender, no provider. */
export class PermanentEmailError extends Error {}

/** Test mode: nothing leaves the machine. The latest messages are kept in memory only. */
export class TestTransport implements EmailTransport {
  readonly outbox: OutgoingEmail[] = [];

  async send(email: OutgoingEmail): Promise<{ providerMessageId: string }> {
    this.outbox.push(email);
    if (this.outbox.length > 100) this.outbox.shift();
    return { providerMessageId: `test-${randomUUID()}` };
  }
}

/** Production has no provider yet (Q-EMAIL-01). Failing is better than appearing to send. */
export class UnconfiguredTransport implements EmailTransport {
  async send(): Promise<never> {
    throw new PermanentEmailError('No email provider is configured.');
  }
}

export interface SmtpSettings {
  host: string;
  port: number;
  secure: boolean;
  user?: string;
  password?: string;
  from: string;
}

/** Real sending through any SMTP server (provider, mailbox or local catcher). Changing the settings switches the provider. */
export class SmtpTransport implements EmailTransport {
  private readonly mailer: Transporter;

  constructor(private readonly settings: SmtpSettings) {
    this.mailer = nodemailer.createTransport({
      host: settings.host,
      port: settings.port,
      secure: settings.secure,
      auth: settings.user ? { user: settings.user, pass: settings.password } : undefined,
    });
  }

  async send(email: OutgoingEmail): Promise<{ providerMessageId: string }> {
    try {
      const info = await this.mailer.sendMail({
        from: this.settings.from,
        to: email.to,
        subject: email.subject,
        text: email.text,
        html: email.html,
      });
      return { providerMessageId: info.messageId ?? `smtp-${randomUUID()}` };
    } catch (error) {
      // 5xx replies (bad address, refused sender) will not succeed on a retry.
      const code = (error as { responseCode?: number }).responseCode;
      if (typeof code === 'number' && code >= 500 && code < 600) {
        throw new PermanentEmailError(`The mail server refused the message (${code}).`);
      }
      throw error;
    }
  }
}

export const createTransport = (config: { nodeEnv: string; smtp?: SmtpSettings }): EmailTransport => {
  if (config.smtp) return new SmtpTransport(config.smtp);
  return config.nodeEnv === 'production' ? new UnconfiguredTransport() : new TestTransport();
};
