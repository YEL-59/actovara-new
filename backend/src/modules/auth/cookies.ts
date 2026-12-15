import type { CookieOptions, Request, Response } from 'express';

export const SESSION_COOKIE = 'actovara_session';

/** No `Domain`, so the cookie belongs to the API host only. Browsers accept `Secure` on localhost. */
const BASE: CookieOptions = { httpOnly: true, secure: true, sameSite: 'lax', path: '/' };

export function setSessionCookie(res: Response, token: string, maxAgeMs?: number): void {
  res.cookie(SESSION_COOKIE, token, maxAgeMs ? { ...BASE, maxAge: maxAgeMs } : BASE);
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE, BASE);
}

export function readSessionCookie(req: Request): string | null {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [name, ...value] = part.trim().split('=');
    if (name === SESSION_COOKIE) {
      const token = value.join('=');
      return /^[A-Za-z0-9_-]{20,100}$/.test(token) ? token : null;
    }
  }
  return null;
}
