'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useSession } from './session';
import { useAction } from './ui';
import { api } from '@/lib/api';
import { DEMO_MODE } from '@/lib/demo';

/** Shown until the person confirms their email; inviting and upgrading wait for it. */
export function VerifyBanner() {
  const { me } = useSession();
  const [sent, setSent] = useState(false);
  const { busy, error, run } = useAction();
  if (me.user.emailVerified) return null;

  async function resend() {
    if (await run(() => api('/auth/resend-verification', { method: 'POST' }))) setSent(true);
  }

  return (
    <div className="notice notice-warn" role="status" style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'space-between' }}>
      <span>
        <b>Confirm your email to invite people and upgrade.</b> We sent a link to {me.user.email}.
        {sent && ' A new one is on its way.'}
        {error instanceof Error && ` ${error.message}`}
      </span>
      <span className="row" style={{ alignItems: 'center' }}>
        {DEMO_MODE && (
          <Link href="/app/inbox" className="btn btn-sm">
            Open demo inbox
          </Link>
        )}
        <button className="btn btn-sm" onClick={resend} disabled={busy || sent}>
          {sent ? 'Sent' : 'Send again'}
        </button>
      </span>
    </div>
  );
}
