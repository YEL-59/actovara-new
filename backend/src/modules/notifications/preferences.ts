import type { Prisma } from '../../generated/prisma/client';

/** One user's choices. The organisation decides the schedule; a user can only narrow it, or add "on expiry day". */
export interface NotificationPrefs {
  thresholds: number[];
  overdueActions: boolean;
  unsubscribed: boolean;
}

/** Days from Gate 1 (docs/08, section 13). */
export const DEFAULT_PREFS: NotificationPrefs = { thresholds: [90, 60, 30, 14, 7], overdueActions: true, unsubscribed: false };

export function readPrefs(stored: Prisma.JsonValue): NotificationPrefs {
  const value = (stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {}) as Record<string, unknown>;
  return {
    thresholds: Array.isArray(value.thresholds) ? value.thresholds.filter((t): t is number => Number.isInteger(t)) : DEFAULT_PREFS.thresholds,
    overdueActions: typeof value.overdueActions === 'boolean' ? value.overdueActions : true,
    unsubscribed: value.unsubscribed === true,
  };
}

export function userSchedule(organisation: readonly number[], prefs: NotificationPrefs): number[] {
  return prefs.thresholds.filter((t) => t === 0 || organisation.includes(t));
}

/**
 * The reminder that is due `days` before expiry: the nearest threshold not yet passed. A run that was
 * missed, or a certificate uploaded late, therefore sends the latest reminder only, never a backlog.
 */
export function dueThreshold(schedule: readonly number[], days: number): number | undefined {
  if (days < 0) return undefined;
  const reached = schedule.filter((t) => t >= days);
  return reached.length ? Math.min(...reached) : undefined;
}
