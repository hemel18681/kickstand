'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { AuthLayout } from '@/components/auth-layout';
import { ErrorNote, Field, fieldAria, formError, PasswordInput, useAction } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { PRICING } from '@/lib/plans';

type FieldName = 'name' | 'email' | 'password';

function SignUpForm() {
  const router = useRouter();
  const params = useSearchParams();
  const invite = params.get('invite') ?? undefined;
  const plan = PRICING.find((p) => p.id === params.get('plan') && p.id !== 'free');
  const [values, setValues] = useState<Record<FieldName, string>>({ name: '', email: '', password: '' });
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({});
  const { busy, error, run } = useAction();

  function set(field: FieldName, value: string) {
    setValues((v) => ({ ...v, [field]: value }));
    // Typing in a field clears its message; the server checks again on submit.
    if (errors[field]) setErrors((e) => ({ ...e, [field]: undefined }));
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const ok = await run(async () => {
      try {
        await api('/auth/sign-up', { body: { ...values, inviteToken: invite } });
      } catch (err) {
        if (err instanceof ApiError) setErrors(err.fields as Partial<Record<FieldName, string>>);
        throw err;
      }
    });
    if (ok) router.replace(plan ? `/app/billing?plan=${plan.id}` : '/app');
  }

  return (
    <form className="form" onSubmit={submit} noValidate>
      <div>
        <h1>{invite ? 'Join your team' : 'Create your account'}</h1>
        <p className="muted" style={{ marginTop: 8 }}>
          {invite
            ? 'Make an account to accept the invitation.'
            : plan
              ? `You picked ${plan.name}. Create your account, confirm your email, then finish the upgrade from Billing.`
              : 'We make a workspace for you, and you can rename it after. Free for up to 3 people, no card needed.'}
        </p>
      </div>
      <ErrorNote error={formError(error)} />
      <Field label="Your name" id="name" error={errors.name}>
        <input {...fieldAria('name', errors.name)} autoComplete="name" required value={values.name} onChange={(e) => set('name', e.target.value)} />
      </Field>
      <Field label="Work email" id="email" error={errors.email}>
        <input {...fieldAria('email', errors.email)} type="email" autoComplete="email" required value={values.email} onChange={(e) => set('email', e.target.value)} />
      </Field>
      <Field label="Password" id="password" hint="At least 10 characters." error={errors.password}>
        <PasswordInput
          {...fieldAria('password', errors.password, true)}
          autoComplete="new-password"
          required
          minLength={10}
          value={values.password}
          onChange={(e) => set('password', e.target.value)}
        />
      </Field>
      <button className="btn btn-primary btn-block" disabled={busy}>
        {busy ? 'Creating your account…' : 'Create account'}
      </button>
      <p className="small muted" style={{ textAlign: 'center' }}>
        By creating an account you agree to the <Link href="/terms">terms</Link> and the <Link href="/privacy">privacy notice</Link>.
      </p>
      <p className="muted" style={{ textAlign: 'center' }}>
        Already have an account?{' '}
        <Link href={invite ? `/sign-in?invite=${encodeURIComponent(invite)}` : plan ? `/sign-in?plan=${plan.id}` : '/sign-in'}>Sign in</Link>
      </p>
    </form>
  );
}

export default function SignUpPage() {
  return (
    <AuthLayout side>
      <Suspense>
        <SignUpForm />
      </Suspense>
    </AuthLayout>
  );
}
