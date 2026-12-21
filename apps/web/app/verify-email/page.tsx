'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { AuthLayout } from '@/components/auth-layout';
import { ErrorNote, Loading, useAction } from '@/components/ui';
import { api, ApiError } from '@/lib/api';

function Verify() {
  const token = useSearchParams().get('token') ?? '';
  const [state, setState] = useState<'working' | 'done' | 'failed'>(token ? 'working' : 'failed');
  const [error, setError] = useState<unknown>(token ? undefined : new Error('This link is incomplete.'));
  const started = useRef(false);
  const resend = useAction();
  const [resent, setResent] = useState(false);

  useEffect(() => {
    // The link works once, so make sure React's development double-run doesn't spend it twice.
    if (!token || started.current) return;
    started.current = true;
    api('/auth/verify-email', { body: { token } })
      .then(() => setState('done'))
      .catch((e) => {
        setError(e);
        setState('failed');
      });
  }, [token]);

  if (state === 'working') return <Loading label="Confirming your email" />;
  if (state === 'done') {
    return (
      <div className="form">
        <h1>Email confirmed</h1>
        <p className="muted">Thanks. You can now invite people and upgrade your plan.</p>
        <Link href="/app" className="btn btn-primary btn-block">
          Go to your workspace
        </Link>
      </div>
    );
  }
  return (
    <div className="form">
      <h1>We couldn&apos;t confirm your email</h1>
      <ErrorNote error={error} />
      <p className="muted">The link may have run out or been used already. You can ask for a new one.</p>
      {resent ? (
        <div className="notice notice-ok" role="status">
          A new link is on its way. Use the newest email.
        </div>
      ) : resend.error instanceof ApiError && resend.error.status === 401 ? (
        <Link href="/sign-in?next=/app" className="btn btn-primary btn-block">
          Sign in to send a new link
        </Link>
      ) : (
        <button
          className="btn btn-primary btn-block"
          disabled={resend.busy}
          onClick={async () => {
            if (await resend.run(() => api('/auth/resend-verification', { method: 'POST' }))) setResent(true);
          }}
        >
          {resend.busy ? 'Sending…' : 'Send me a new link'}
        </button>
      )}
      {!(resend.error instanceof ApiError && resend.error.status === 401) && <ErrorNote error={resend.error} />}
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
