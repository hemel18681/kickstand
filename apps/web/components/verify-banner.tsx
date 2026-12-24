'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useConfig } from './config';
import { useSession } from './session';
import { useAction, useLoad } from './ui';
import { api } from '@/lib/api';
import { inboxLabel } from '@/lib/nav';
import type { Overview } from '@/lib/types';

/** Shown on every workspace page until the person confirms their email; inviting and upgrading wait for it. */
export function VerifyBanner() {
  const { me, refresh } = useSession();
  const config = useConfig();
  const [sent, setSent] = useState(false);
  const { busy, error, run } = useAction();
  if (me.user.emailVerified) return null;

  async function resend() {
    let alreadyVerified = false;
    if (await run(async () => void ({ alreadyVerified } = await api<{ alreadyVerified: boolean }>('/auth/resend-verification', { method: 'POST' })))) {
      // Confirmed in another tab or on another device: reload, and the banner goes away.
      if (alreadyVerified) await refresh();
      else setSent(true);
    }
  }

  const where =
    config.inbox !== 'off'
      ? ` It's in the ${inboxLabel(config.inbox).toLowerCase()}.`
      : config.mailTransport === 'log'
        ? " This server prints emails in the API's console, so the link is there."
        : '';

  return (
    <div className="notice notice-warn banner" role="status">
      <span>
        <b>Confirm your email to invite people and upgrade.</b> We sent a link to {me.user.email}.{where}
        {sent && ' A new one is on its way.'}
        {error instanceof Error && ` ${error.message}`}
      </span>
      <span className="row" style={{ alignItems: 'center' }}>
        {config.inbox !== 'off' && (
          <Link href="/app/inbox" className="btn btn-sm">
            Open {inboxLabel(config.inbox).toLowerCase()}
          </Link>
        )}
        <button className="btn btn-sm" onClick={resend} disabled={busy || sent}>
          {sent ? 'Sent' : busy ? 'Sending…' : 'Send again'}
        </button>
      </span>
    </div>
  );
}

/** What members of a suspended workspace see on every page: that it's read-only, why, and who to ask. */
export function SuspendedBanner() {
  const { workspace } = useSession();
  const orgId = workspace?.id;
  const { data } = useLoad(() => (orgId ? api<Overview>(`/orgs/${orgId}`) : Promise.resolve(undefined)), [orgId]);
  if (!workspace?.suspended) return null;
  return (
    <div className="notice notice-bad banner" role="status">
      <span>
        <b>{workspace.name} is suspended, so it&apos;s read-only.</b> You can look around, but nothing can be changed until it&apos;s restored.
        {data?.suspensionReason && (
          <>
            {' '}
            Reason given: <q>{data.suspensionReason}</q>
          </>
        )}{' '}
        {workspace.role === 'owner' ? 'Reply to the email from support, or contact them, to restore it.' : 'An owner of this workspace can contact support to restore it.'}
      </span>
    </div>
  );
}
