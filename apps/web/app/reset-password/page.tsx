'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { AuthLayout } from '@/components/auth-layout';
import { ErrorNote, Field, fieldAria, fieldError, formError, PasswordInput, useAction } from '@/components/ui';
import { api, ApiError } from '@/lib/api';

function ResetForm() {
  const token = useSearchParams().get('token') ?? '';
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [mismatch, setMismatch] = useState(false);
  const [done, setDone] = useState<'signed-in' | 'sign-in-again'>();
  const { busy, error, run } = useAction();

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (password !== repeat) {
      setMismatch(true);
      return;
    }
    let result: { signInAgain?: boolean } | undefined;
    if (await run(async () => void (result = await api<{ signInAgain?: boolean }>('/auth/reset-password', { body: { token, password } }))))
      setDone(result?.signInAgain ? 'sign-in-again' : 'signed-in');
  }

  // A link that is wrong, used or expired: say so and offer a new one straight away.
  const linkDead = error instanceof ApiError && error.status === 400 && !fieldError(error, 'password');

  if (!token || linkDead) {
    return (
      <div className="form">
        <h1>{token ? 'This link no longer works' : 'This link is incomplete'}</h1>
        <p className="muted">
          {token ? 'Reset links work once and expire after an hour. Ask for a new one and use the newest email.' : 'Open the link from your email again, or ask for a new one.'}
        </p>
        <Link href="/forgot-password" className="btn btn-primary btn-block">
          Send me a new link
        </Link>
        <Link href="/sign-in" className="btn btn-block">
          Back to sign in
        </Link>
      </div>
    );
  }

  if (done) {
    return (
      <div className="form">
        <h1>Password changed</h1>
        <p className="muted">
          {done === 'signed-in'
            ? "You're signed in here, and every other device has been signed out."
            : 'Every device has been signed out. Your account uses two-step sign-in, so sign in again with your new password and a code.'}
        </p>
        <Link href={done === 'signed-in' ? '/app' : '/sign-in'} className="btn btn-primary btn-block">
          {done === 'signed-in' ? 'Go to your workspace' : 'Sign in'}
        </Link>
      </div>
    );
  }

  const pwError = fieldError(error, 'password');
  return (
    <form className="form" onSubmit={submit} noValidate>
      <h1>Choose a new password</h1>
      <ErrorNote error={formError(error)} />
      <Field label="New password" id="password" hint="At least 10 characters." error={pwError}>
        <PasswordInput {...fieldAria('password', pwError, true)} autoComplete="new-password" minLength={10} required value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      <Field label="Type it again" id="repeat" error={mismatch ? "The two passwords don't match." : undefined}>
        <PasswordInput
          {...fieldAria('repeat', mismatch ? 'x' : undefined)}
          autoComplete="new-password"
          required
          value={repeat}
          onChange={(e) => {
            setRepeat(e.target.value);
            setMismatch(false);
          }}
        />
      </Field>
      <button className="btn btn-primary btn-block" disabled={busy || !password || !repeat}>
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
