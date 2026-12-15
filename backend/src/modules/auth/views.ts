/** API shapes of `User` and `Organisation` (frontend/src/types/domain.ts). Secrets are never copied. */
import type { Organisation, User } from '../../generated/prisma/client';

export const userView = (u: User) => ({
  _id: u.id,
  orgId: u.orgId,
  name: u.name,
  email: u.email,
  role: u.role,
  status: u.status,
  jobTitle: u.jobTitle ?? undefined,
  notificationPrefs: u.notificationPrefs,
  lastLoginAt: u.lastLoginAt?.toISOString(),
  createdAt: u.createdAt.toISOString(),
});

export const organisationView = (o: Organisation) => ({
  _id: o.id,
  name: o.name,
  legalName: o.legalName ?? undefined,
  email: o.email,
  phone: o.phone ?? undefined,
  address: { line1: o.addressLine1, line2: o.addressLine2 ?? undefined, city: o.city, postcode: o.postcode },
  settings: {
    reminderThresholds: o.reminderThresholds,
    dueSoonDays: o.dueSoonDays,
    reminderRecipients: o.reminderRecipients,
    timezone: o.timezone,
  },
  seatLimit: o.seatLimit,
  status: o.status,
  createdAt: o.createdAt.toISOString(),
});

export interface AuthPayload {
  user: ReturnType<typeof userView>;
  org: ReturnType<typeof organisationView> | null;
}
