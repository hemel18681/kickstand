'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { AuthLayout } from '@/components/auth-layout';
import { ErrorNote, fieldError, useAction } from '@/components/ui';
import { api, ApiError } from '@/lib/api';

function SignUpForm() {
  const router = useRouter();
  const invite = useSearchParams().get('invite') ?? undefined;
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const { busy, error, run } = useAction();

  async function submit(e: FormEvent) {
    e.preventDefault();
    const ok = await run(() => api('/auth/sign-up', { body: { name, email, password, inviteToken: invite } }));
    if (ok) router.replace('/app');
  }

  const general = error instanceof ApiError && Object.keys(error.fields).length > 0 ? undefined : error;

  return (
    <form className="form" onSubmit={submit} noValidate>
      <div>
        <h1>{invite ? 'Join your team' : 'Create your workspace'}</h1>
        <p className="muted" style={{ marginTop: 8 }}>
          {invite ? 'Make an account to accept the invitation.' : 'Free for up to 3 people. No card needed.'}
        </p>
      </div>
      <ErrorNote error={general} />
      <label className="field">
        Your name
        <input autoComplete="name" required value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!fieldError(error, 'name')} />
        {fieldError(error, 'name') && <span className="error">{fieldError(error, 'name')}</span>}
      </label>
      <label className="field">
        Work email
        <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!!fieldError(error, 'email')} />
        {fieldError(error, 'email') && <span className="error">{fieldError(error, 'email')}</span>}
      </label>
      <label className="field">
        Password
        <input
          type="password"
          autoComplete="new-password"
          required
          minLength={10}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          aria-invalid={!!fieldError(error, 'password')}
          aria-describedby="pw-hint"
        />
        <span id="pw-hint" className="small muted">
          At least 10 characters.
        </span>
        {fieldError(error, 'password') && <span className="error">{fieldError(error, 'password')}</span>}
      </label>
      <button className="btn btn-primary btn-block" disabled={busy}>
        {busy ? 'Creating…' : 'Create account'}
      </button>
      <p className="muted" style={{ textAlign: 'center' }}>
        Already have an account? <Link href={invite ? `/sign-in?invite=${encodeURIComponent(invite)}` : '/sign-in'}>Sign in</Link>
      </p>
    </form>
  );
}

export default function SignUpPage() {
  return (
    <AuthLayout>
      <Suspense>
        <SignUpForm />
      </Suspense>
    </AuthLayout>
  );
}
