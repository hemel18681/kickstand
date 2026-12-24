'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState, type FormEvent } from 'react';
import { useFeedback } from '@/components/feedback';
import { useSession } from '@/components/session';
import { Avatar, ErrorNote, Field, fieldAria, fieldError, formError, PasswordInput, Saved, useAction } from '@/components/ui';
import { api } from '@/lib/api';

const MAX_DATA_URL = 90_000;
const SIZE = 128;

/** Shrinks a picture to a 128 px square in the browser, so the server only ever stores a few kilobytes. */
export async function shrinkPicture(file: File): Promise<string> {
  if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) throw new Error('Choose a PNG, JPG or WebP picture.');
  if (file.size > 10 * 1024 * 1024) throw new Error('That picture is over 10 MB. Choose a smaller one.');
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser can’t resize pictures.');
  // Crop to the middle square, then scale down.
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, SIZE, SIZE);
  bitmap.close?.();
  for (const [type, quality] of [
    ['image/webp', 0.85],
    ['image/jpeg', 0.85],
    ['image/jpeg', 0.6],
  ] as const) {
    const url = canvas.toDataURL(type, quality);
    if (url.startsWith(`data:${type}`) && url.length <= MAX_DATA_URL) return url;
  }
  throw new Error('That picture is still too big after shrinking. Try another one.');
}

export function ProfileTab() {
  const { me, refresh } = useSession();
  const router = useRouter();
  const { confirm } = useFeedback();
  const [name, setName] = useState(me.user.name);
  const profile = useAction();
  const [saved, setSaved] = useState(false);
  const photo = useAction();
  const fileRef = useRef<HTMLInputElement>(null);
  const resend = useAction();
  const [resent, setResent] = useState(false);

  const [deletePassword, setDeletePassword] = useState('');
  const remove = useAction();

  async function saveName(e: FormEvent) {
    e.preventDefault();
    setSaved(false);
    if (await profile.run(() => api('/auth/me', { method: 'PATCH', body: { name: name.trim() } }))) {
      await refresh();
      setSaved(true);
      window.setTimeout(() => setSaved(false), 2500);
    }
  }

  async function pickPhoto(file: File | undefined) {
    if (!file) return;
    await photo.run(async () => {
      const avatarUrl = await shrinkPicture(file);
      await api('/auth/me', { method: 'PATCH', body: { avatarUrl } });
      await refresh();
    });
    if (fileRef.current) fileRef.current.value = '';
  }

  async function removePhoto() {
    if (await photo.run(() => api('/auth/me', { method: 'PATCH', body: { avatarUrl: null } }))) await refresh();
  }

  async function deleteAccount(e: FormEvent) {
    e.preventDefault();
    const ok = await confirm({
      title: 'Delete your account?',
      body: 'Your profile, sign-ins and memberships are removed for good. Workspaces where you are the only owner must be handed over or deleted first.',
      confirmLabel: 'Delete my account',
      danger: true,
      typeToConfirm: { label: `Type ${me.user.email} to confirm`, expected: me.user.email },
    });
    if (!ok) return;
    if (await remove.run(() => api('/auth/delete-account', { body: { password: deletePassword } }))) {
      window.localStorage.clear();
      router.replace('/sign-in?deleted=1');
    }
  }

  const nameError = fieldError(profile.error, 'name');
  const deleteError = fieldError(remove.error, 'password');

  return (
    <div className="stack" style={{ gap: 16 }}>
      <section className="card stack" style={{ gap: 14 }}>
        <h2>Photo</h2>
        <div className="row" style={{ alignItems: 'center', gap: 16 }}>
          <Avatar name={me.user.name} src={me.user.avatarUrl} accent size={64} />
          <div className="stack" style={{ gap: 8 }}>
            <div className="row" style={{ gap: 8 }}>
              <label className="btn btn-sm" aria-disabled={photo.busy}>
                {photo.busy ? 'Saving…' : me.user.avatarUrl ? 'Change photo' : 'Upload a photo'}
                <input
                  ref={fileRef}
                  className="sr-only"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => pickPhoto(e.target.files?.[0])}
                  disabled={photo.busy}
                />
              </label>
              {me.user.avatarUrl && (
                <button type="button" className="btn btn-sm btn-link" onClick={removePhoto} disabled={photo.busy}>
                  Remove photo
                </button>
              )}
            </div>
            <span className="small muted">PNG, JPG or WebP. We crop it to a square and shrink it before saving.</span>
          </div>
        </div>
        <ErrorNote error={photo.error} />
      </section>

      <form className="card stack" onSubmit={saveName} noValidate style={{ gap: 14 }}>
        <h2>Profile</h2>
        <ErrorNote error={formError(profile.error)} />
        <Field label="Name" id="profile-name" error={nameError}>
          <input {...fieldAria('profile-name', nameError)} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required maxLength={80} />
        </Field>
        <Field
          label="Email"
          id="profile-email"
          hint={
            me.user.emailVerified ? (
              'Confirmed.'
            ) : (
              <>
                Not confirmed yet.{' '}
                <button
                  type="button"
                  className="btn-link"
                  disabled={resend.busy || resent}
                  onClick={async () => {
                    let alreadyVerified = false;
                    if (await resend.run(async () => void ({ alreadyVerified } = await api<{ alreadyVerified: boolean }>('/auth/resend-verification', { method: 'POST' })))) {
                      if (alreadyVerified) await refresh();
                      else setResent(true);
                    }
                  }}
                >
                  {resent ? 'Sent. Check your email.' : 'Send the link again'}
                </button>
              </>
            )
          }
        >
          <input {...fieldAria('profile-email', undefined, true)} value={me.user.email} readOnly />
        </Field>
        <ErrorNote error={resend.error} />
        <div className="row">
          <button className="btn btn-primary" disabled={profile.busy || !name.trim() || name.trim() === me.user.name}>
            {profile.busy ? 'Saving…' : 'Save profile'}
          </button>
          <Saved show={saved} />
        </div>
      </form>

      <form className="card stack danger-zone" onSubmit={deleteAccount} noValidate style={{ gap: 14 }}>
        <h2>Delete your account</h2>
        <p className="muted">
          This can&apos;t be undone. If you&apos;re the only owner of a workspace, hand it to someone else or delete it on the Workspaces tab first.
        </p>
        <ErrorNote error={formError(remove.error)} />
        <Field label="Your password" id="delete-password" error={deleteError}>
          <PasswordInput
            {...fieldAria('delete-password', deleteError)}
            autoComplete="current-password"
            value={deletePassword}
            onChange={(e) => setDeletePassword(e.target.value)}
          />
        </Field>
        <button className="btn btn-danger" style={{ alignSelf: 'flex-start' }} disabled={remove.busy || !deletePassword}>
          {remove.busy ? 'Deleting…' : 'Delete my account'}
        </button>
      </form>
    </div>
  );
}
