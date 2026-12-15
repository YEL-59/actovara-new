import { HttpException } from '@nestjs/common';
import type { Prisma, PrismaClient } from '../../generated/prisma/client';
import { hashToken } from './session.service';

export const MAX_FAILED_LOGINS = 10;
export const LOCK_MINUTES = 15;

export interface Attempt {
  attempts: number;
  locked_until: Date | null;
  already_locked: boolean;
}

type Db = PrismaClient | Prisma.TransactionClient;
const keyFor = (email: string) => hashToken(email.trim().toLowerCase());

export function lockedError(until: Date): HttpException {
  const minutes = Math.min(LOCK_MINUTES, Math.max(1, Math.ceil((until.getTime() - Date.now()) / 60_000)));
  return new HttpException(`Too many failed sign-in attempts. This account is locked for ${minutes} more minute${minutes === 1 ? '' : 's'}.`, 423);
}

export async function countAttempt(db: Db, email: string): Promise<Attempt> {
  const [row] = await db.$queryRaw<Attempt[]>`SELECT * FROM auth_throttle_attempt(${keyFor(email)})`;
  return row;
}

export async function clearAttempts(db: Db, email: string): Promise<void> {
  await db.$executeRaw`SELECT auth_throttle_clear(${keyFor(email)})`;
}
