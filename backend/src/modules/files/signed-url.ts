import { createHmac, timingSafeEqual } from 'node:crypto';
import { GoneException, NotFoundException } from '@nestjs/common';

export const DEFAULT_SIGNED_URL_TTL_SECONDS = 300;
export const MAX_SIGNED_URL_TTL_SECONDS = 900;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PART = /^[A-Za-z0-9_-]+$/;

export type FileDisposition = 'inline' | 'attachment';

export interface SignedFileClaims {
  orgId: string;
  fileId: string;
  disposition: FileDisposition;
  expiresAt: Date;
}

interface RawClaims {
  o: string;
  f: string;
  d: FileDisposition;
  exp: number;
}

function hmac(body: string, secret: string): string {
  return createHmac('sha256', secret).update(body).digest('base64url');
}

export function signFileToken(
  input: { orgId: string; fileId: string; disposition: FileDisposition; ttlSeconds?: number },
  secret: string,
  now = new Date(),
): { token: string; expiresAt: Date } {
  const ttl = input.ttlSeconds ?? DEFAULT_SIGNED_URL_TTL_SECONDS;
  if (!Number.isInteger(ttl) || ttl < 1 || ttl > MAX_SIGNED_URL_TTL_SECONDS) {
    throw new Error(`Signed URL lifetime must be between 1 and ${MAX_SIGNED_URL_TTL_SECONDS} seconds.`);
  }
  const exp = Math.floor(now.getTime() / 1000) + ttl;
  const payload: RawClaims = { o: input.orgId, f: input.fileId, d: input.disposition, exp };
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  return { token: `${body}.${hmac(body, secret)}`, expiresAt: new Date(exp * 1000) };
}

/** Verifies HMAC signature and expiry before any database query runs (docs/14, section 6). */
export function verifyFileToken(token: string, secret: string, now = new Date()): SignedFileClaims {
  const parts = token.split('.');
  if (parts.length !== 2 || !PART.test(parts[0]) || !PART.test(parts[1])) {
    throw new NotFoundException('File not found');
  }
  const [body, sig] = parts;
  const expected = hmac(body, secret);
  if (sig.length !== expected.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
    throw new NotFoundException('File not found');
  }

  let parsed: Partial<RawClaims>;
  try {
    parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Partial<RawClaims>;
  } catch {
    throw new NotFoundException('File not found');
  }

  if (
    typeof parsed.o !== 'string' ||
    !UUID.test(parsed.o) ||
    typeof parsed.f !== 'string' ||
    !UUID.test(parsed.f) ||
    (parsed.d !== 'inline' && parsed.d !== 'attachment') ||
    typeof parsed.exp !== 'number' ||
    !Number.isInteger(parsed.exp)
  ) {
    throw new NotFoundException('File not found');
  }

  if (parsed.exp <= Math.floor(now.getTime() / 1000)) {
    throw new GoneException('This download link has expired.');
  }

  return { orgId: parsed.o, fileId: parsed.f, disposition: parsed.d, expiresAt: new Date(parsed.exp * 1000) };
}
