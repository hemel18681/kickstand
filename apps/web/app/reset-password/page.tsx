'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { AuthLayout } from '@/components/auth-layout';
import { ErrorNote, useAction } from '@/components/ui';
import { api } from '@/lib/api';

function ResetForm() {
  const token = useSearchParams().get('token') ?? '';
  const [password, setPassword] = useState('');
  const [done, setDone] = useState(false);
  const { busy, error, run } = useAction();

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (await run(() => api('/auth/reset-password', { body: { token, password } }))) setDone(true);
  }

  if (!token) {
    return (
      <div className="form">
        <h1>This link is incomplete</h1>
        <p className="muted">Open the link from your email again, or ask for a new one.</p>
        <Link href="/forgot-password" className="btn btn-block">
          Get a new link
        </Link>
      </div>
    );
  }

  if (done) {
    return (
      <div className="form">
        <h1>Password changed</h1>
        <p className="muted">You&apos;re signed in here, and every other device has been signed out.</p>
        <Link href="/app" className="btn btn-primary btn-block">
          Go to your workspace
        </Link>
      </div>
    );
  }

  return (
    <form className="form" onSubmit={submit} noValidate>
      <h1>Choose a new password</h1>
      <ErrorNote error={error} />
      <label className="field">
        New password
        <input type="password" autoComplete="new-password" minLength={10} required value={password} onChange={(e) => setPassword(e.target.value)} />
        <span className="small muted">At least 10 characters.</span>
      </label>
      <button className="btn btn-primary btn-block" disabled={busy}>
        {busy ? 'Saving…' : 'Save password'}
      </button>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <AuthLayout>
      <Suspense>
        <ResetForm />
      </Suspense>
    </AuthLayout>
  );
}
