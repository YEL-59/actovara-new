import type { ApiEnvelope } from '@/types/domain';
import { http } from './api';
import { USE_MOCKS } from './config';

/** One in-app notification for the signed-in user. */
export interface InboxItem {
  _id: string;
  kind: string;
  title: string;
  body: string;
  link?: string;
  createdAt: string;
  readAt: string | null;
}

export interface InboxList {
  items: InboxItem[];
  unread: number;
}

export interface InboxQuery {
  page?: number;
  limit?: number;
  unread?: boolean;
}

// Mock mode keeps a small in-memory list, so the screens can be tried without the API.
let mockItems: InboxItem[] = [
  {
    _id: 'inbox-demo-1',
    kind: 'action_assigned',
    title: 'Action assigned: ACT-0002',
    body: 'Replace smoke detector batteries',
    link: '/actions',
    createdAt: new Date(Date.now() - 3600_000).toISOString(),
    readAt: null,
  },
  {
    _id: 'inbox-demo-2',
    kind: 'verification_requested',
    title: 'Verification requested: ACT-0003',
    body: 'Gas safety remedial work',
    link: '/actions',
    createdAt: new Date(Date.now() - 86_400_000).toISOString(),
    readAt: new Date(Date.now() - 80_000_000).toISOString(),
  },
];

const mockEnvelope = <T>(data: T, message = 'OK'): ApiEnvelope<T> => ({ success: true, statusCode: 200, message, data });
const unreadOf = (items: InboxItem[]) => items.filter((i) => !i.readAt).length;

export const inboxService = {
  list(query: InboxQuery = {}): Promise<ApiEnvelope<InboxList>> {
    if (!USE_MOCKS) return http.get<InboxList>('/notifications/inbox', query);
    const items = query.unread ? mockItems.filter((i) => !i.readAt) : mockItems;
    return Promise.resolve(mockEnvelope<InboxList>({ items: [...items], unread: unreadOf(mockItems) }));
  },

  unreadCount(): Promise<ApiEnvelope<{ unread: number }>> {
    if (!USE_MOCKS) return http.get<{ unread: number }>('/notifications/inbox/unread-count');
    return Promise.resolve(mockEnvelope({ unread: unreadOf(mockItems) }));
  },

  markRead(id: string): Promise<ApiEnvelope<{ unread: number }>> {
    if (!USE_MOCKS) return http.patch<{ unread: number }>(`/notifications/inbox/${id}/read`);
    mockItems = mockItems.map((i) => (i._id === id && !i.readAt ? { ...i, readAt: new Date().toISOString() } : i));
    return Promise.resolve(mockEnvelope({ unread: unreadOf(mockItems) }));
  },

  markAllRead(): Promise<ApiEnvelope<{ unread: number }>> {
    if (!USE_MOCKS) return http.post<{ unread: number }>('/notifications/inbox/read-all');
    const now = new Date().toISOString();
    mockItems = mockItems.map((i) => (i.readAt ? i : { ...i, readAt: now }));
    return Promise.resolve(mockEnvelope({ unread: 0 }));
  },
};
