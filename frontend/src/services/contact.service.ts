import { http } from './api';
import { USE_MOCKS } from './config';
import type { ApiEnvelope } from '@/types/domain';

export interface ContactInput {
  name: string;
  email: string;
  company?: string;
  topic: string;
  message: string;
  /** Hidden honeypot field. Real people leave it empty; bots often fill it in. */
  website?: string;
}

export type ContactStatus = 'open' | 'closed';

export interface ContactMessage {
  id: string;
  name: string;
  email: string;
  company: string;
  topic: string;
  message: string;
  status: ContactStatus;
  createdAt: string;
  handledAt: string | null;
}

export interface ContactInbox {
  open: number;
  items: ContactMessage[];
}

const ok = <T>(data: T, message = ''): ApiEnvelope<T> => ({ success: true, statusCode: 200, message, data });

/** Mock mode keeps messages in memory for the session, so the inbox can be tried without the API. */
let mockInbox: ContactMessage[] = [
  {
    id: 'mock-1',
    name: 'Sample sender',
    email: 'sender@example.com',
    company: 'Sample Lettings',
    topic: 'Question about my property records',
    message: 'Sample message for the inbox. Replace with real messages from the live form.',
    status: 'open',
    createdAt: new Date().toISOString(),
    handledAt: null,
  },
];

/**
 * The public Contact form and the platform admin's inbox. Mock mode works in memory. The live calls go to
 * /api/public/contact and /api/admin/contact-messages.
 */
export const contactService = {
  async send(input: ContactInput): Promise<ApiEnvelope<{ received: boolean }>> {
    if (!USE_MOCKS) {
      return http.post<{ received: boolean }>('/public/contact', input);
    }
    await new Promise((resolve) => setTimeout(resolve, 700));
    return { success: true, statusCode: 201, message: 'Message received.', data: { received: true } };
  },

  async list(status?: ContactStatus): Promise<ApiEnvelope<ContactInbox>> {
    if (!USE_MOCKS) {
      return http.get<ContactInbox>('/admin/contact-messages', status ? { status } : undefined);
    }
    const items = status ? mockInbox.filter((m) => m.status === status) : mockInbox;
    return ok({ open: mockInbox.filter((m) => m.status === 'open').length, items: [...items] });
  },

  async setStatus(id: string, status: ContactStatus): Promise<ApiEnvelope<ContactMessage>> {
    if (!USE_MOCKS) {
      return http.patch<ContactMessage>(`/admin/contact-messages/${id}`, { status });
    }
    const now = new Date().toISOString();
    mockInbox = mockInbox.map((m) => (m.id === id ? { ...m, status, handledAt: status === 'closed' ? now : null } : m));
    const updated = mockInbox.find((m) => m.id === id);
    if (!updated) throw new Error('Message not found.');
    return ok(updated, 'Message updated');
  },
};
