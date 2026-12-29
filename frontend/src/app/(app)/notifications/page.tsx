'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Bell, CheckCheck, Inbox } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert, Badge, Button, Card, EmptyState, Skeleton } from '@/components/ui';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { errorMessage, inboxService, type InboxItem } from '@/services';

const KIND_LABEL: Record<string, string> = {
  action_assigned: 'Action assigned',
  verification_requested: 'Verification requested',
};

export default function NotificationsPage() {
  const router = useRouter();
  const [items, setItems] = useState<InboxItem[] | null>(null);
  const [unread, setUnread] = useState(0);
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await inboxService.list({ limit: 50, unread: onlyUnread });
      setItems(res.data.items);
      setUnread(res.data.unread);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [onlyUnread]);

  useEffect(() => {
    setItems(null);
    void load();
  }, [load]);

  async function open(item: InboxItem) {
    if (!item.readAt) {
      try {
        const res = await inboxService.markRead(item._id);
        setUnread(res.data.unread);
      } catch {
        // Opening the item still works if marking it read fails; the list refreshes next time.
      }
    }
    if (item.link) router.push(item.link);
    else void load();
  }

  async function markAll() {
    setBusy(true);
    try {
      await inboxService.markAllRead();
      setUnread(0);
      setItems((prev) => prev?.map((i) => ({ ...i, readAt: i.readAt ?? new Date().toISOString() })) ?? prev);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications"
        description="Actions assigned to you and verifications waiting for review"
        actions={
          unread > 0 && (
            <Button variant="secondary" leftIcon={<CheckCheck className="h-4 w-4" />} isLoading={busy} onClick={markAll}>
              Mark all as read
            </Button>
          )
        }
      />

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter notifications">
        {[
          { label: 'All', value: false },
          { label: `Unread${unread ? ` (${unread})` : ''}`, value: true },
        ].map((f) => (
          <button
            key={f.label}
            type="button"
            aria-pressed={onlyUnread === f.value}
            onClick={() => setOnlyUnread(f.value)}
            className={cn(
              'focus-ring h-9 rounded-full border px-4 text-sm font-semibold transition',
              onlyUnread === f.value ? 'border-ink bg-ink text-white' : 'border-line bg-surface text-ink hover:border-ink-subtle',
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      {error && <Alert tone="error" title="Notifications could not be loaded" onRetry={load}>{error}</Alert>}

      {items === null && !error && (
        <div className="space-y-3" aria-busy="true" aria-label="Loading notifications">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-20 w-full rounded-xl" />
          ))}
        </div>
      )}

      {items && items.length === 0 && !error && (
        <EmptyState
          icon={<Inbox />}
          title={onlyUnread ? 'No unread notifications' : 'No notifications yet'}
          description="You will see new assignments and verification requests here."
          action={
            onlyUnread ? (
              <Button variant="secondary" onClick={() => setOnlyUnread(false)}>
                Show all notifications
              </Button>
            ) : undefined
          }
        />
      )}

      {items && items.length > 0 && (
        <ul className="space-y-3">
          {items.map((item) => {
            const isUnread = !item.readAt;
            return (
              <li key={item._id}>
                <Card padding="sm" className={cn('flex items-start gap-4', isUnread && 'border-brand-200 bg-brand-50/40')}>
                  <span
                    className={cn(
                      'mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full',
                      isUnread ? 'bg-brand-600 text-white' : 'bg-table-head text-ink-muted',
                    )}
                    aria-hidden
                  >
                    <Bell className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={item.kind === 'verification_requested' ? 'warn' : 'info'}>{KIND_LABEL[item.kind] ?? 'Notification'}</Badge>
                      {isUnread && <span className="text-meta font-semibold text-brand-700">Unread</span>}
                    </div>
                    <p className={cn('mt-1 text-sm text-ink', isUnread ? 'font-semibold' : 'font-medium')}>{item.title}</p>
                    {item.body && <p className="mt-0.5 truncate text-sm text-ink-muted">{item.body}</p>}
                    <p className="mt-1 text-meta text-ink-muted">{formatDateTime(item.createdAt)}</p>
                  </div>
                  {item.link ? (
                    <Button variant="ghost" size="sm" onClick={() => open(item)} aria-label={`Open: ${item.title}`}>
                      Open
                    </Button>
                  ) : (
                    isUnread && (
                      <Button variant="ghost" size="sm" onClick={() => open(item)}>
                        Mark read
                      </Button>
                    )
                  )}
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      <p className="text-meta text-ink-muted">
        Email reminders are sent separately. You can change them in <Link href="/settings/notifications" className="font-semibold text-brand-700 underline">notification settings</Link>.
      </p>
    </div>
  );
}
