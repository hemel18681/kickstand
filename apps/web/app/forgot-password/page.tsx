'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { AuthLayout } from '@/components/auth-layout';
import { useConfig } from '@/components/config';
import { ErrorNote, Field, fieldAria, useAction } from '@/components/ui';
import { api } from '@/lib/api';
import { inboxLabel } from '@/lib/nav';

/** Seconds before "Send it again" works, so a double press doesn't spend the rate limit. */
const COOLDOWN = 30;

export default function ForgotPasswordPage() {
  const config = useConfig();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(0);
  const [wait, setWait] = useState(0);
  const { busy, error, run } = useAction();

  useEffect(() => {
    if (wait <= 0) return;
    const t = window.setTimeout(() => setWait((w) => w - 1), 1000);
    return () => window.clearTimeout(t);
  }, [wait]);

  async function send(e?: FormEvent) {
    e?.preventDefault();
    if (await run(() => api('/auth/forgot-password', { body: { email } }))) {
      setSent((n) => n + 1);
      setWait(COOLDOWN);
    }
  }

  return (
    <AuthLayout>
      {sent > 0 ? (
        <div className="form">
          <h1>Check your email</h1>
          {/* Same message whether or not the account exists, so this page can't be used to find accounts. */}
          <p className="muted">
            If {email} has an account, a reset link is on its way. It works once and expires in an hour.
            {config.inbox !== 'off' && ` On this server it lands in the ${inboxLabel(config.inbox).toLowerCase()}.`}
          </p>
          {sent > 1 && (
            <div className="notice notice-ok" role="status">
              We sent another link. Use the newest one.
            </div>
          )}
          <ErrorNote error={error} />
          <button className="btn btn-block" onClick={() => send()} disabled={busy || wait > 0}>
            {busy ? 'Sending…' : wait > 0 ? `Send it again in ${wait}s` : 'Send it again'}
          </button>
          <button className="btn-link" style={{ alignSelf: 'center' }} onClick={() => setSent(0)}>
            Use a different email
          </button>
          <Link href="/sign-in" className="btn btn-block">
            Back to sign in
          </Link>
        </div>
      ) : (
        <form className="form" onSubmit={send} noValidate>
          <div>
            <h1>Reset your password</h1>
            <p className="muted" style={{ marginTop: 8 }}>
              We&apos;ll email you a link to choose a new one.
            </p>
          </div>
          <ErrorNote error={error} />
          <Field label="Email" id="email">
            <input {...fieldAria('email')} type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <button className="btn btn-primary btn-block" disabled={busy || !email.trim()}>
            {busy ? 'Sending…' : 'Send reset link'}
          </button>
          <p className="muted" style={{ textAlign: 'center' }}>
            <Link href="/sign-in">Back to sign in</Link>
          </p>
        </form>
      )}
    </AuthLayout>
  );
}
