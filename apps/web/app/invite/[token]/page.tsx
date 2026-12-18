'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { AuthLayout } from '@/components/auth-layout';
import { ErrorNote, Loading, useAction, useLoad } from '@/components/ui';
import { api } from '@/lib/api';
import { roleLabel } from '@/lib/format';
import type { InvitationPreview, Me } from '@/lib/types';

const WORKSPACE_KEY = 'kickstand.workspace';

export default function InvitePage() {
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  const invite = useLoad(() => api<InvitationPreview>(`/invitations/${encodeURIComponent(token)}`), [token]);
  const [me, setMe] = useState<Me | null>();
  const accept = useAction();

  useEffect(() => {
    // Signed out (or the check failed): offer sign-up and sign-in instead of joining.
    api<Me>('/auth/me')
      .then(setMe)
      .catch(() => setMe(null));
  }, []);

  async function join() {
    let orgId = '';
    const ok = await accept.run(async () => {
      orgId = (await api<{ orgId: string }>(`/invitations/${encodeURIComponent(token)}/accept`, { method: 'POST' })).orgId;
    });
    if (ok) {
      localStorage.setItem(WORKSPACE_KEY, orgId);
      router.replace('/app');
    }
  }

  const q = `invite=${encodeURIComponent(token)}`;
  const preview = invite.data;

  return (
    <AuthLayout>
      {invite.error ? (
        <div className="form">
          <h1>This invitation can&apos;t be found</h1>
          <p className="muted">Ask the person who invited you to send a new one.</p>
          <Link href="/" className="btn btn-block">
            Go to the home page
          </Link>
        </div>
      ) : !preview || me === undefined ? (
        <Loading />
      ) : preview.status !== 'pending' ? (
        <div className="form">
          <h1>This invitation is {preview.status === 'accepted' ? 'already used' : preview.status}</h1>
          <p className="muted">Ask someone at {preview.orgName} to invite you again.</p>
        </div>
      ) : (
        <div className="form">
          <div>
            <span className="chip chip-acc">Invitation</span>
            <h1 style={{ marginTop: 12 }}>Join {preview.orgName}</h1>
            <p className="muted" style={{ marginTop: 8 }}>
              {preview.invitedBy ?? 'Someone'} invited {preview.email} as {roleLabel(preview.role).toLowerCase()}.
            </p>
          </div>
          <ErrorNote error={accept.error} />
          {me ? (
            <>
              {me.user.email.toLowerCase() !== preview.email.toLowerCase() && (
                <div className="notice notice-warn">
                  You&apos;re signed in as {me.user.email}. This invitation is for {preview.email}, so sign in with that address to accept it.
                </div>
              )}
              <button className="btn btn-primary btn-block" onClick={join} disabled={accept.busy}>
                {accept.busy ? 'Joining…' : `Join ${preview.orgName}`}
              </button>
            </>
          ) : (
            <>
              <Link href={`/sign-up?${q}`} className="btn btn-primary btn-block">
                Create an account
              </Link>
              <Link href={`/sign-in?${q}`} className="btn btn-block">
                I already have an account
              </Link>
            </>
          )}
        </div>
      )}
    </AuthLayout>
  );
}
