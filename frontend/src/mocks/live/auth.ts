/** Stands in for ../auth in live builds, so no demo accounts or passwords are shipped. See next.config.mjs. */
import type * as Demo from '../auth';

export type { TokenKind, TokenRecord } from '../auth';

function unavailable(): never {
  throw new Error('Demo sign-in is not part of this build.');
}

export const DEMO_PASSWORD = '';
export const LOCKED_DEMO_EMAIL = '';
export const DEMO_USERS: typeof Demo.DEMO_USERS = [];
export const DEMO_TOKENS = { resetValid: '', resetExpired: '', resetUsed: '', inviteValid: '', inviteExpired: '' };
export const MAX_FAILED_LOGINS = 10;
export const LOCK_MINUTES = 15;
export const RESET_TTL_MINUTES = 60;
export const INVITE_TTL_DAYS = 7;
export const hashPassword: typeof Demo.hashPassword = unavailable;
export const authMock = new Proxy({}, { get: () => unavailable }) as typeof Demo.authMock;
