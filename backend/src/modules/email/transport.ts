import { randomUUID } from 'node:crypto';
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

export const createTransport = (nodeEnv: string): EmailTransport =>
  nodeEnv === 'production' ? new UnconfiguredTransport() : new TestTransport();
