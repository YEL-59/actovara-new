'use client';

import { useState } from 'react';
import { BellOff } from 'lucide-react';
import { Logo } from '@/components/layout/Logo';
import { Alert, Button, Card } from '@/components/ui';
import { errorMessage, isApiError, notificationsService } from '@/services';

/** Shape of a signed token: orgId.userId.signature (see backend unsubscribe-token). Checked here so a broken link is caught before any click. */
const TOKEN_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[A-Za-z0-9_-]{20,}$/;

/** One deliberate click: mail scanners that open links must not unsubscribe anyone. */
export function UnsubscribePanel({ token }: { token: string }) {
  const [state, setState] = useState<'ask' | 'sending' | 'done' | 'invalid'>(() => (TOKEN_SHAPE.test(token) ? 'ask' : 'invalid'));
  const [error, setError] = useState<string | null>(null);

  const stop = async () => {
    setState('sending');
    setError(null);
    try {
      await notificationsService.unsubscribe(token);
      setState('done');
    } catch (err) {
      if (isApiError(err) && err.statusCode === 404) setState('invalid');
      else {
        setError(errorMessage(err));
        setState('ask');
      }
    }
  };

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 bg-canvas px-4 py-10">
      <Logo tone="dark" />
      <Card padding="md" className="w-full max-w-md space-y-4 shadow-card sm:p-7">
        <h1 className="text-xl font-bold text-ink">Stop reminder emails</h1>
        {state === 'done' ? (
          <Alert tone="success" title="Done">
            You will no longer receive reminder emails. Invitations and password resets are still sent. You can turn reminders back on in your
            notification settings.
          </Alert>
        ) : state === 'invalid' ? (
          <Alert tone="error" title="This link is not valid">
            Open the latest reminder email and use its link, or change your notification settings after signing in.
          </Alert>
        ) : (
          <>
            <p className="text-sm text-ink-muted">Certificate expiry and action reminders to your email address will stop.</p>
            {error && (
              <Alert tone="error" title="That did not work">
                {error}
              </Alert>
            )}
            <Button className="w-full" isLoading={state === 'sending'} leftIcon={<BellOff className="h-4 w-4" aria-hidden />} onClick={stop}>
              Stop reminder emails
            </Button>
          </>
        )}
      </Card>
    </main>
  );
}
