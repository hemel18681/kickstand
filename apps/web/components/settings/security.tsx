'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { useFeedback } from '@/components/feedback';
import { useSession } from '@/components/session';
import { CopyButton, ErrorNote, Field, fieldAria, fieldError, formError, Loading, PasswordInput, Saved, useAction, useLoad } from '@/components/ui';
import { api } from '@/lib/api';
import { deviceLabel, plural, timeAgo } from '@/lib/format';
import type { SignInSession } from '@/lib/types';

/** "JBSW Y3DP EHPK 3PXP": easier to read out and type than one long string. */
export function groupKey(secret: string): string {
  return secret.replace(/(.{4})/g, '$1 ').trim();
}

function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const text = codes.join('\n');
  const download = () => {
    const blob = new Blob([`Kickstand recovery codes\nEach code works once.\n\n${text}\n`], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'kickstand-recovery-codes.txt';
    a.click();
    URL.revokeObjectURL(a.href);
  };
  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="notice notice-warn" role="status">
        Save these recovery codes somewhere safe now. Each one signs you in once if you lose your phone. You won&apos;t see them again.
      </div>
      <ul className="codes" aria-label="Recovery codes">
        {codes.map((c) => (
          <li key={c}>
            <code>{c}</code>
          </li>
        ))}
      </ul>
      <div className="row" style={{ gap: 8 }}>
        <CopyButton text={text} label="Copy codes" />
        <button type="button" className="btn btn-sm" onClick={download}>
          Download as a file
        </button>
        <button type="button" className="btn btn-sm btn-primary" onClick={onDone}>
          I&apos;ve saved them
        </button>
      </div>
    </div>
  );
}

function TwoFactor() {
  const { me, refresh } = useSession();
  const { confirm, toast } = useFeedback();
  const [setup, setSetup] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [code, setCode] = useState('');
  const [codes, setCodes] = useState<string[] | null>(null);
  const [password, setPassword] = useState('');
  const action = useAction();
  const enabled = me.user.twoFactorEnabled;

  async function start() {
    await action.run(async () => setSetup(await api<{ secret: string; otpauthUrl: string }>('/auth/2fa/setup', { method: 'POST' })));
  }

  async function enable(e: FormEvent) {
    e.preventDefault();
    await action.run(async () => {
      const res = await api<{ recoveryCodes: string[] }>('/auth/2fa/enable', { body: { code } });
      setCodes(res.recoveryCodes);
      setSetup(null);
      setCode('');
    });
  }

  async function newCodes() {
    await action.run(async () => {
      const res = await api<{ recoveryCodes: string[] }>('/auth/2fa/recovery-codes', { body: { password } });
      setCodes(res.recoveryCodes);
      setPassword('');
    });
  }

  async function disable() {
    const ok = await confirm({
      title: 'Turn off two-step sign-in?',
      body: 'Signing in will only need your password again, and your recovery codes stop working.',
      confirmLabel: 'Turn it off',
      danger: true,
    });
    if (!ok) return;
    if (await action.run(() => api('/auth/2fa/disable', { body: { password } }))) {
      setPassword('');
      await refresh();
      toast('Two-step sign-in is off.');
    }
  }

  const codeError = fieldError(action.error, 'code');
  const passwordError = fieldError(action.error, 'password');

  if (codes) {
    return (
      <section className="card stack" style={{ gap: 14 }}>
        <h2>Two-step sign-in is on</h2>
        <RecoveryCodes
          codes={codes}
          onDone={async () => {
            setCodes(null);
            await refresh();
          }}
        />
      </section>
    );
  }

  return (
    <section className="card stack" style={{ gap: 14 }}>
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <h2>Two-step sign-in</h2>
        <span className={enabled ? 'chip chip-ok' : 'chip'}>{enabled ? 'On' : 'Off'}</span>
      </div>
      <ErrorNote error={formError(action.error)} />

      {!enabled && !setup && (
        <>
          <p className="muted">After your password, you&apos;ll type a 6-digit code from an app such as Google Authenticator, 1Password or Authy.</p>
          <button type="button" className="btn btn-primary" style={{ alignSelf: 'flex-start' }} onClick={start} disabled={action.busy}>
            {action.busy ? 'Starting…' : 'Turn on two-step sign-in'}
          </button>
        </>
      )}

      {!enabled && setup && (
        <form className="stack" onSubmit={enable} noValidate style={{ gap: 14 }}>
          <ol className="numbered">
            <li>
              <b>Add Kickstand to your authenticator app.</b> Choose &quot;enter a setup key&quot; and type this key, or on your phone open the link below.
              <div className="secret" style={{ marginTop: 8 }}>
                <code aria-label="Setup key">{groupKey(setup.secret)}</code>
                <CopyButton text={setup.secret} label="Copy key" />
              </div>
              <a className="small" href={setup.otpauthUrl}>
                Open in my authenticator app
              </a>
            </li>
            <li>
              <b>Type the 6-digit code the app shows.</b>
            </li>
          </ol>
          <Field label="Code from the app" id="totp-code" error={codeError}>
            <input
              {...fieldAria('totp-code', codeError)}
              className="code-input"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]*"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
            />
          </Field>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn btn-primary" disabled={action.busy || code.length !== 6}>
              {action.busy ? 'Checking…' : 'Turn on'}
            </button>
            <button type="button" className="btn" onClick={() => setSetup(null)} disabled={action.busy}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {enabled && (
        <>
          <p className="muted">
            You sign in with your password and a code from your app. {plural(me.recoveryCodesLeft, 'recovery code')} left.
            {me.recoveryCodesLeft <= 2 && ' Make new ones soon.'}
          </p>
          <Field label="Your password" id="twofa-password" error={passwordError} hint="Needed to make new recovery codes or turn this off.">
            <PasswordInput
              {...fieldAria('twofa-password', passwordError, true)}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn" onClick={newCodes} disabled={action.busy || !password}>
              Make new recovery codes
            </button>
            <button type="button" className="btn btn-danger" onClick={disable} disabled={action.busy || !password}>
              Turn off
            </button>
          </div>
        </>
      )}
    </section>
  );
}

function ChangePassword() {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const action = useAction();
  const [saved, setSaved] = useState(false);
  const mismatch = repeat.length > 0 && next !== repeat ? 'The two new passwords don’t match.' : undefined;

  async function save(e: FormEvent) {
    e.preventDefault();
    if (mismatch) return;
    setSaved(false);
    if (await action.run(() => api('/auth/change-password', { body: { currentPassword: current, newPassword: next } }))) {
      setCurrent('');
      setNext('');
      setRepeat('');
      setSaved(true);
      window.setTimeout(() => setSaved(false), 3000);
    }
  }

  const newError = fieldError(action.error, 'newPassword');
  return (
    <form className="card stack" onSubmit={save} noValidate style={{ gap: 14 }}>
      <h2>Password</h2>
      <ErrorNote error={formError(action.error)} />
      <Field label="Current password" id="pw-current" error={fieldError(action.error, 'currentPassword')}>
        <PasswordInput {...fieldAria('pw-current')} autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
      </Field>
      <Field label="New password" id="pw-new" error={newError} hint="At least 10 characters. Your other devices will be signed out.">
        <PasswordInput {...fieldAria('pw-new', newError, true)} autoComplete="new-password" minLength={10} value={next} onChange={(e) => setNext(e.target.value)} />
      </Field>
      <Field label="New password again" id="pw-repeat" error={mismatch}>
        <PasswordInput {...fieldAria('pw-repeat', mismatch)} autoComplete="new-password" value={repeat} onChange={(e) => setRepeat(e.target.value)} />
      </Field>
      <div className="row">
        <button className="btn btn-primary" disabled={action.busy || !current || next.length < 10 || next !== repeat}>
          {action.busy ? 'Saving…' : 'Change password'}
        </button>
        <Saved show={saved} label="Password changed" />
      </div>
    </form>
  );
}

function Sessions() {
  const router = useRouter();
  const { confirm, toast } = useFeedback();
  const list = useLoad(() => api<SignInSession[]>('/auth/sessions'), []);
  const action = useAction();

  async function revoke(s: SignInSession) {
    if (await action.run(() => api(`/auth/sessions/${s.id}`, { method: 'DELETE' }))) {
      await list.reload();
      toast(`Signed out ${deviceLabel(s.userAgent)}.`);
    }
  }

  async function everywhere() {
    const ok = await confirm({
      title: 'Sign out everywhere?',
      body: 'Every device is signed out, including this one. You’ll need your password to sign in again.',
      confirmLabel: 'Sign out everywhere',
      danger: true,
    });
    if (!ok) return;
    if (await action.run(() => api('/auth/sign-out-everywhere', { method: 'POST' }))) {
      window.localStorage.clear();
      router.replace('/sign-in?signed-out=1');
    }
  }

  return (
    <section className="card card-flush">
      <div className="card-head">
        <h2>Where you&apos;re signed in</h2>
      </div>
      <div style={{ padding: '0 20px' }}>
        <ErrorNote error={action.error ?? list.error} />
      </div>
      {!list.data ? (
        <div style={{ padding: 20 }}>
          <Loading />
        </div>
      ) : (
        <ul className="list list-wrap" style={{ padding: '0 20px' }}>
          {list.data.map((s) => (
            <li key={s.id}>
              <span style={{ flex: '1 1 220px' }}>
                <b>{deviceLabel(s.userAgent)}</b>
                {s.current && <span className="chip chip-ok" style={{ marginLeft: 8 }}>This device</span>}
                <span className="small muted" style={{ display: 'block' }}>
                  {s.ip ? `${s.ip}, ` : ''}last active {timeAgo(s.lastSeenAt)}
                </span>
              </span>
              {!s.current && (
                <button className="btn btn-sm" onClick={() => revoke(s)} disabled={action.busy}>
                  Sign out
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <div style={{ padding: 20 }}>
        <button className="btn btn-danger" onClick={everywhere} disabled={action.busy}>
          Sign out everywhere
        </button>
      </div>
    </section>
  );
}

export function SecurityTab() {
  return (
    <div className="stack" style={{ gap: 16 }}>
      <ChangePassword />
      <TwoFactor />
      <Sessions />
    </div>
  );
}
