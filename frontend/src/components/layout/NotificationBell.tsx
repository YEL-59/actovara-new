'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Bell } from 'lucide-react';
import { inboxService } from '@/services';
import { cn } from '@/lib/utils';

const REFRESH_MS = 60_000;

/** Header bell with the unread count. It refreshes every minute and when the tab regains focus. */
export function NotificationBell() {
  const pathname = usePathname() ?? '';
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const load = () => {
      inboxService
        .unreadCount()
        .then((res) => {
          if (!cancelled) setUnread(res.data.unread);
        })
        .catch(() => undefined); // The bell is a convenience; a failed refresh keeps the last count.
    };
    load();
    const timer = window.setInterval(load, REFRESH_MS);
    window.addEventListener('focus', load);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener('focus', load);
    };
  }, []);

  const active = pathname.startsWith('/notifications');
  const label = unread > 0 ? `Notifications, ${unread} unread` : 'Notifications';
  return (
    <Link
      href="/notifications"
      aria-label={label}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'focus-ring relative inline-flex h-10 w-10 items-center justify-center rounded-lg text-ink hover:bg-table-head',
        active && 'bg-table-head',
      )}
    >
      <Bell className="h-5 w-5" aria-hidden />
      {unread > 0 && (
        <span
          aria-hidden
          className="absolute right-1 top-1 flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-danger-600 px-1 text-[10px] font-bold leading-none text-white"
        >
          {unread > 9 ? '9+' : unread}
        </span>
      )}
    </Link>
  );
}
