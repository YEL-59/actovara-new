'use client';

/** Session against the live API (task 8.1): `GET /auth/me` and the httpOnly session cookie. */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { can as canRole } from '@/lib/permissions';
import { clearCsrf, SESSION_CHANGED, SESSION_ENDED } from '@/services/api';
import { authService, type AuthPayload } from '@/services/auth.service';
import { SessionContext, type SessionValue } from './session-context';

export function LiveSessionProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [auth, setAuth] = useState<AuthPayload | null>(null);
  const [signedOutByUser, setSignedOutByUser] = useState(false);

  const load = useCallback(async () => {
    try {
      setAuth((await authService.me()).data);
    } catch {
      setAuth(null);
    } finally {
      setReady(true);
    }
  }, []);

  useEffect(() => {
    void load();
    const ended = () => setAuth(null);
    const changed = () => void load();
    window.addEventListener(SESSION_ENDED, ended);
    window.addEventListener(SESSION_CHANGED, changed);
    return () => {
      window.removeEventListener(SESSION_ENDED, ended);
      window.removeEventListener(SESSION_CHANGED, changed);
    };
  }, [load]);

  const signInAs = useCallback(async () => {
    clearCsrf();
    setSignedOutByUser(false);
    await load();
  }, [load]);

  const signOut = useCallback(() => {
    // The local session ends even if the call fails.
    void authService
      .logout()
      .catch(() => undefined)
      .finally(() => {
        clearCsrf();
        setSignedOutByUser(true);
        setAuth(null);
      });
  }, []);

  const value = useMemo<SessionValue>(
    () => ({
      ready,
      user: auth?.user ?? null,
      org: auth?.org ?? null,
      role: auth?.user.role ?? null,
      can: (p) => canRole(auth?.user.role, p),
      switchRole: () => undefined,
      signInAs,
      signOut,
      signedOutByUser,
    }),
    [ready, auth, signInAs, signOut, signedOutByUser],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}
