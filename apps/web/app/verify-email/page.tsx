'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { AuthLayout } from '@/components/auth-layout';
import { ErrorNote, Loading, useAction } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import type { Me } from '@/lib/types';

type VerifyResult = { alreadyVerified: boolean };

// One request per link for the life of the page, even if the component mounts twice
// (React's development double-run, a Suspense remount): the link only works once.
const verifying = new Map<string, Promise<VerifyResult>>();

function verifyOnce(token: string) {
  let run = verifying.get(token);
  if (!run) {
    run = api<VerifyResult>('/auth/verify-email', { body: { token } });
    verifying.set(token, run);
  }
  return run;
}

/** Is the signed-in person (if anyone) already confirmed? Used when a link fails, so a confirmed email never reads as a failure. */
async function alreadyConfirmed(): Promise<boolean> {
  try {
    return (await api<Me>('/auth/me')).user.emailVerified;
  } catch {
    return false;
  }
}

function Confirmed({ again }: { again: boolean }) {
  return (
    <div className="form">
      <h1>{again ? 'Your email is confirmed' : 'Email confirmed'}</h1>
      <p className="muted">
        {again ? 'This link was used already, and your email is confirmed. There is nothing else to do.' : 'Thanks. You can now invite people and upgrade your plan.'}
      </p>
      <Link href="/app" className="btn btn-primary btn-block">
        Go to your workspace
      </Link>
    </div>
  );
}

function Verify() {
  const token = useSearchParams().get('token') ?? '';
  const [state, setState] = useState<'working' | 'done' | 'already' | 'failed'>(token ? 'working' : 'failed');
  const [error, setError] = useState<unknown>(token ? undefined : new Error('This link is incomplete. Open the link from the email again.'));
  const resend = useAction();
  const [resent, setResent] = useState(false);

  useEffect(() => {
    if (!token) return;
    let live = true;
    verifyOnce(token)
      .then((r) => live && setState(r.alreadyVerified ? 'already' : 'done'))
      .catch(async (e) => {
        const confirmed = await alreadyConfirmed();
        if (!live) return;
        if (confirmed) setState('already');
        else {
          setError(e);
          setState('failed');
        }
      });
    return () => {
      live = false;
    };
  }, [token]);

  if (state === 'working') return <Loading label="Confirming your email" />;
  if (state === 'done' || state === 'already') return <Confirmed again={state === 'already'} />;
  const signedOut = resend.error instanceof ApiError && resend.error.status === 401;
  return (
    <div className="form">
      <h1>We couldn&apos;t confirm your email</h1>
      <ErrorNote error={error} />
      {resent ? (
        <div className="notice notice-ok" role="status">
          A new link is on its way. Use the newest email.
        </div>
      ) : signedOut ? (
        <Link href="/sign-in?next=/app" className="btn btn-primary btn-block">
          Sign in to send a new link
        </Link>
      ) : (
        <button
          className="btn btn-primary btn-block"
          disabled={resend.busy}
          onClick={async () => {
            let result: VerifyResult | undefined;
            if (await resend.run(async () => void (result = await api<VerifyResult>('/auth/resend-verification', { method: 'POST' })))) {
              if (result?.alreadyVerified) setState('already');
              else setResent(true);
            }
          }}
        >
          {resend.busy ? 'Sending…' : 'Send me a new link'}
        </button>
      )}
      {!signedOut && <ErrorNote error={resend.error} />}
      <Link href="/app" className="btn btn-block">
        Go to your workspace
      </Link>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <AuthLayout>
      <Suspense>
        <Verify />
      </Suspense>
    </AuthLayout>
  );
}
