import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Names one user, signed so it cannot be forged. It never expires (an old email must still work) and
 * can only ever stop reminders.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const mac = (payload: string, secret: string) => createHmac('sha256', secret).update(`unsubscribe:${payload}`).digest('base64url');

export function signUnsubscribe(orgId: string, userId: string, secret: string): string {
  return `${orgId}.${userId}.${mac(`${orgId}.${userId}`, secret)}`;
}

export function readUnsubscribe(token: string, secret: string): { orgId: string; userId: string } | null {
  const [orgId, userId, given, extra] = token.split('.');
  if (extra !== undefined || !given || !UUID.test(orgId) || !UUID.test(userId ?? '')) return null;
  const expected = Buffer.from(mac(`${orgId}.${userId}`, secret));
  const actual = Buffer.from(given);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  return { orgId, userId };
}
