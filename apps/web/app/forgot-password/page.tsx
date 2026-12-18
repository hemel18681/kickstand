'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { AuthLayout } from '@/components/auth-layout';
import { ErrorNote, useAction } from '@/components/ui';
import { api } from '@/lib/api';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const { busy, error, run } = useAction();

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (await run(() => api('/auth/forgot-password', { body: { email } }))) setSent(true);
  }

  return (
    <AuthLayout>
      {sent ? (
        <div className="form">
          <h1>Check your email</h1>
          {/* Same message whether or not the account exists, so this page can't be used to find accounts. */}
          <p className="muted">If {email} has an account, a reset link is on its way. It works once and expires in an hour.</p>
          <Link href="/sign-in" className="btn btn-block">
            Back to sign in
          </Link>
        </div>
      ) : (
        <form className="form" onSubmit={submit} noValidate>
          <div>
            <h1>Reset your password</h1>
            <p className="muted" style={{ marginTop: 8 }}>
              We&apos;ll email you a link to choose a new one.
            </p>
          </div>
          <ErrorNote error={error} />
          <label className="field">
            Email
            <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <button className="btn btn-primary btn-block" disabled={busy}>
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
