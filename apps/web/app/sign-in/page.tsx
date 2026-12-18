'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { AuthLayout } from '@/components/auth-layout';
import { ErrorNote, useAction } from '@/components/ui';
import { api } from '@/lib/api';
import { safeNext } from '@/lib/redirect';

function SignInForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get('next'));
  const invite = params.get('invite');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const { busy, error, run } = useAction();

  async function submit(e: FormEvent) {
    e.preventDefault();
    const ok = await run(() => api('/auth/sign-in', { body: { email, password } }));
    if (ok) router.replace(invite ? `/invite/${encodeURIComponent(invite)}` : next);
  }

  return (
    <form className="form" onSubmit={submit} noValidate>
      <div>
        <h1>Welcome back</h1>
        <p className="muted" style={{ marginTop: 8 }}>
          Sign in to your workspace.
        </p>
      </div>
      <ErrorNote error={error} />
      <label className="field">
        Email
        <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      <label className="field">
        <span style={{ display: 'flex', justifyContent: 'space-between' }}>
          Password
          <Link href="/forgot-password" style={{ fontWeight: 500 }}>
            Forgot password?
          </Link>
        </span>
        <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>
      <button className="btn btn-primary btn-block" disabled={busy}>
        {busy ? 'Signing in…' : 'Sign in'}
      </button>
      <p className="muted" style={{ textAlign: 'center' }}>
        New here? <Link href={invite ? `/sign-up?invite=${encodeURIComponent(invite)}` : '/sign-up'}>Create an account</Link>
      </p>
    </form>
  );
}

export default function SignInPage() {
  return (
    <AuthLayout>
      <Suspense>
        <SignInForm />
      </Suspense>
    </AuthLayout>
  );
}
