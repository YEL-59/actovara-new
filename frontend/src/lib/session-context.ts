import { createContext } from 'react';
import type { Permission } from '@/lib/permissions';
import type { Organisation, Role, User } from '@/types/domain';

export interface SessionValue {
  /** False until the session has been read on the client (avoids hydration mismatch). */
  ready: boolean;
  user: User | null;
  org: Organisation | null;
  role: Role | null;
  can: (permission: Permission) => boolean;
  /** Demo data only. Does nothing against the live API. */
  switchRole: (role: Role) => void;
  /** Start a session for a user who has just authenticated (login or accepted invite). */
  signInAs: (userId: string, remember?: boolean) => void | Promise<void>;
  signOut: () => void;
  /** True after the user chose "Sign out" in this page session (vs. arriving unauthenticated). */
  signedOutByUser: boolean;
}

export const SessionContext = createContext<SessionValue | null>(null);
