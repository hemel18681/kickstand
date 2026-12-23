'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { AuthLayout } from '@/components/auth-layout';
import { useConfig } from '@/components/config';
import { ErrorNote, Field, fieldAria, fieldError, formError, PasswordInput, useAction } from '@/components/ui';
import { api } from '@/lib/api';
import { DEMO_PASSWORD, DEMO_PEOPLE } from '@/lib/demo';
import { safeNext } from '@/lib/redirect';
import type { Me, TwoFactorChallenge } from '@/lib/types';

function SignInForm() {
  const router = useRouter();
  const params = useSearchParams();
  const config = useConfig();
  const next = safeNext(params.get('next'));
  const invite = params.get('invite');
  const plan = params.get('plan');
  const signedOut = params.get('signed-out') === '1';
  const deleted = params.get('deleted') === '1';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [ticket, setTicket] = useState<string>();
  const [code, setCode] = useState('');
  const [useRecovery, setUseRecovery] = useState(false);
  const { busy, error, run, setError } = useAction();
  const demo = useAction();

  function done() {
    if (invite) router.replace(`/invite/${encodeURIComponent(invite)}`);
    else if (plan === 'pro' || plan === 'business') router.replace(`/app/billing?plan=${plan}`);
    else router.replace(next);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    let challenge: TwoFactorChallenge | undefined;
    const ok = await run(async () => {
      const res = await api<Me | TwoFactorChallenge>('/auth/sign-in', { body: { email, password } });
      if ('twoFactorRequired' in res) challenge = res;
    });
    if (!ok) return;
    if (challenge) setTicket(challenge.ticket);
    else done();
  }

  async function submitCode(e: FormEvent) {
    e.preventDefault();
    if (await run(() => api('/auth/sign-in/2fa', { body: { ticket, code: code.replace(/\s/g, '') } }))) done();
  }

  async function signInAs(personEmail: string) {
    if (await demo.run(() => api('/auth/demo-sign-in', { body: { email: personEmail } }))) {
      router.replace(personEmail.startsWith('founder@') ? '/admin' : '/app');
    }
  }

  if (ticket) {
    return (
      <form className="form" onSubmit={submitCode} noValidate>
        <div>
          <h1>Two-step sign-in</h1>
          <p className="muted" style={{ marginTop: 8 }}>
            {useRecovery ? 'Enter one of the recovery codes you saved. Each one works once.' : 'Enter the 6-digit code from your authenticator app.'}
          </p>
        </div>
        <ErrorNote error={formError(error)} />
        <Field label={useRecovery ? 'Recovery code' : 'Code'} id="code" error={fieldError(error, 'code')}>
          <input
            {...fieldAria('code', fieldError(error, 'code'))}
            className={useRecovery ? undefined : 'code-input'}
            inputMode={useRecovery ? 'text' : 'numeric'}
            autoComplete="one-time-code"
            autoFocus
            maxLength={useRecovery ? 20 : 7}
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
        </Field>
        <button className="btn btn-primary btn-block" disabled={busy || code.trim().length < 6}>
          {busy ? 'Checking…' : 'Sign in'}
        </button>
        <p className="muted" style={{ textAlign: 'center' }}>
          <button
            type="button"
            className="btn-link"
            onClick={() => {
              setUseRecovery((r) => !r);
              setCode('');
              setError(undefined);
            }}
          >
            {useRecovery ? 'Use the code from my app' : 'Lost your phone? Use a recovery code'}
          </button>
        </p>
        <p className="small muted" style={{ textAlign: 'center' }}>
          The code step expires after 10 minutes.{' '}
          <button type="button" className="btn-link" onClick={() => setTicket(undefined)}>
            Start again
          </button>
        </p>
      </form>
    );
  }

  return (
    <div className="form">
      {signedOut && (
        <div className="notice notice-ok" role="status">
          You&apos;re signed out. See you next time.
        </div>
      )}
      {deleted && (
        <div className="notice notice-ok" role="status">
          Your account is deleted. Thanks for trying Kickstand.
        </div>
      )}
      {config.publicDemo && (
        <section className="demo-logins" aria-labelledby="demo-title">
          <b id="demo-title">Try the live demo in one click</b>
          <div className="stack" style={{ gap: 8 }}>
            {DEMO_PEOPLE.map((p) => (
              <button key={p.email} type="button" className="btn btn-block" style={{ justifyContent: 'space-between' }} onClick={() => signInAs(p.email)} disabled={demo.busy}>
                <span>{p.name}</span>
                <span className="small muted">{p.label}</span>
              </button>
            ))}
          </div>
          <ErrorNote error={demo.error} />
        </section>
      )}
      <form className="form" onSubmit={submit} noValidate>
        <div>
          <h1>Welcome back</h1>
          <p className="muted" style={{ marginTop: 8 }}>
            Sign in to your workspace.
          </p>
        </div>
        {/* Field problems show under their own field; only a whole-form problem (wrong password, locked) shows here. */}
        <ErrorNote error={formError(error)} />
        <Field label="Email" id="email" error={fieldError(error, 'email')}>
          <input
            {...fieldAria('email', fieldError(error, 'email'))}
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        <div className="field">
          <span className="label-row">
            <label htmlFor="password">Password</label>
            <Link href="/forgot-password">Forgot password?</Link>
          </span>
          <PasswordInput
            {...fieldAria('password', fieldError(error, 'password'))}
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {fieldError(error, 'password') && (
            <span id="password-error" className="error" role="alert">
              {fieldError(error, 'password')}
            </span>
          )}
        </div>
        <button className="btn btn-primary btn-block" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
        <p className="muted" style={{ textAlign: 'center' }}>
          New here? <Link href={invite ? `/sign-up?invite=${encodeURIComponent(invite)}` : plan ? `/sign-up?plan=${plan}` : '/sign-up'}>Create an account</Link>
        </p>
      </form>
      {config.inbox === 'local' && !config.publicDemo && (
        <details className="card" style={{ padding: '4px 16px' }}>
          <summary style={{ fontSize: 15 }}>Seeded demo accounts</summary>
          <p className="small muted" style={{ margin: '8px 0 10px' }}>
            After <code>npm run seed</code>, these accounts exist with the password <code>{DEMO_PASSWORD}</code>. Choose one to fill the form.
          </p>
          <div className="stack" style={{ gap: 6, paddingBottom: 12 }}>
            {DEMO_PEOPLE.map((p) => (
              <button
                key={p.email}
                type="button"
                className="btn btn-block demo-fill"
                onClick={() => {
                  setEmail(p.email);
                  setPassword(DEMO_PASSWORD);
                }}
              >
                <span className="demo-fill-email">{p.email}</span>
                <span className="small muted">{p.label}</span>
              </button>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

export default function SignInPage() {
  return (
    <AuthLayout side>
      <Suspense>
        <SignInForm />
      </Suspense>
    </AuthLayout>
  );
}
