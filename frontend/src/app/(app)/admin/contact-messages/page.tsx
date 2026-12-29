'use client';

import React, { useEffect, useState } from 'react';
import { Inbox } from 'lucide-react';
import { Alert, Badge, Button, Card, EmptyState, LoadingRegion, Skeleton, useToast } from '@/components/ui';
import { PageHeader } from '@/components/layout/PageHeader';
import { ContactInbox, ContactMessage, ContactStatus, contactService } from '@/services';
import { errorMessage } from '@/services/errors';

type Filter = 'all' | ContactStatus;
const FILTERS: { value: Filter; label: string }[] = [
  { value: 'open', label: 'Open' },
  { value: 'closed', label: 'Closed' },
  { value: 'all', label: 'All' },
];

const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/** Platform admin inbox for messages sent from the public Contact form. */
export default function ContactMessagesPage() {
  const { toast } = useToast();
  const [filter, setFilter] = useState<Filter>('open');
  const [inbox, setInbox] = useState<ContactInbox | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = async (f: Filter = filter) => {
    setLoadError(null);
    try {
      const res = await contactService.list(f === 'all' ? undefined : f);
      setInbox(res.data);
    } catch (err) {
      setLoadError(errorMessage(err));
    }
  };

  useEffect(() => {
    setInbox(null);
    void load(filter);
    // Reload when the filter changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter]);

  async function toggle(item: ContactMessage) {
    const next: ContactStatus = item.status === 'open' ? 'closed' : 'open';
    setBusyId(item.id);
    try {
      await contactService.setStatus(item.id, next);
      toast({ tone: 'success', title: next === 'closed' ? 'Marked as closed' : 'Marked as open' });
      await load(filter);
    } catch (err) {
      toast({ tone: 'error', title: 'Could not update', description: errorMessage(err) });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Contact messages"
        description={inbox ? `${inbox.open} open ${inbox.open === 1 ? 'message' : 'messages'} waiting for a reply.` : 'Messages sent from the Contact form.'}
      />

      <div role="group" aria-label="Filter messages" className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.value}
            type="button"
            aria-pressed={filter === f.value}
            onClick={() => setFilter(f.value)}
            className={
              filter === f.value
                ? 'focus-ring inline-flex min-h-[40px] items-center rounded-full bg-brand-600 px-4 text-sm font-semibold text-white'
                : 'focus-ring inline-flex min-h-[40px] items-center rounded-full border border-line bg-surface px-4 text-sm font-semibold text-ink hover:border-brand-600/40'
            }
          >
            {f.label}
          </button>
        ))}
      </div>

      {loadError && (
        <Alert tone="error" title="Could not load messages" onRetry={() => void load(filter)}>
          {loadError}
        </Alert>
      )}

      {!loadError && !inbox && (
        <LoadingRegion label="Loading messages">
          <div className="space-y-4">
            <Skeleton className="h-36 w-full" />
            <Skeleton className="h-36 w-full" />
          </div>
        </LoadingRegion>
      )}

      {inbox && inbox.items.length === 0 && (
        <EmptyState
          icon={<Inbox className="h-6 w-6" aria-hidden />}
          title={filter === 'open' ? 'No open messages' : 'No messages here'}
          description="Messages from the Contact form appear here."
          action={filter !== 'all' ? <Button variant="secondary" onClick={() => setFilter('all')}>Show all messages</Button> : undefined}
        />
      )}

      {inbox && inbox.items.length > 0 && (
        <ul className="space-y-4">
          {inbox.items.map((item) => (
            <li key={item.id}>
              <Card padding="md" className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-base font-semibold text-ink">{item.name}</p>
                    <p className="break-all text-sm text-ink-muted">
                      <a href={`mailto:${item.email}`} className="focus-ring rounded underline underline-offset-2 hover:text-ink">
                        {item.email}
                      </a>
                      {item.company && <span> · {item.company}</span>}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={item.status === 'open' ? 'warn' : 'neutral'}>{item.status === 'open' ? 'Open' : 'Closed'}</Badge>
                    <Badge tone="info">{item.topic}</Badge>
                  </div>
                </div>

                <p className="whitespace-pre-line text-[15px] leading-7 text-ink">{item.message}</p>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
                  <p className="text-meta text-ink-muted">
                    Received {dateFormat.format(new Date(item.createdAt))}
                    {item.handledAt && <> · Closed {dateFormat.format(new Date(item.handledAt))}</>}
                  </p>
                  <Button variant="secondary" size="sm" isLoading={busyId === item.id} onClick={() => void toggle(item)}>
                    {item.status === 'open' ? 'Mark as closed' : 'Reopen'}
                  </Button>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
