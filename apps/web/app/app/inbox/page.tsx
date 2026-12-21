'use client';

import Link from 'next/link';
import { useConfig } from '@/components/config';
import { inboxLabel } from '@/lib/nav';
import { EmptyState, ErrorNote, Loading, PageHead, useLoad } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { linkIn, timeAgo } from '@/lib/format';
import type { InboxEmail } from '@/lib/types';

/** The path inside this app that an email's button leads to, so the demo can follow it. */
function appLink(text: string): string | undefined {
  for (const path of ['/verify-email', '/invite/', '/reset-password']) {
    const url = linkIn(text, path);
    if (url) {
      const u = new URL(url);
      return u.pathname + u.search;
    }
  }
  return undefined;
}

export default function InboxPage() {
  const { data, error } = useLoad(() => api<InboxEmail[]>('/dev/inbox'), []);
  const off = error instanceof ApiError && error.status === 404;
  const config = useConfig();
  const label = inboxLabel(config.inbox);
  const local = config.inbox !== 'demo';

  return (
    <div className="stack" style={{ gap: 24, maxWidth: 820 }}>
      <PageHead eyebrow={local ? 'Development' : 'Demo'} title={label}>
        {local
          ? 'This server doesn’t send real email. Every message it would send, to anyone, lands here so you can follow the links.'
          : 'On the public demo no real email is sent. Messages to you, and invitations you send, land here instead.'}
      </PageHead>
      {off ? (
        <div className="notice notice-info">The inbox is turned off on this server, so check your real email. With MAIL_TRANSPORT=log the messages are printed in the API&apos;s console.</div>
      ) : (
        <ErrorNote error={error} />
      )}
      {!data && !error && <Loading />}
      {data && data.length === 0 && (
        <section className="card card-flush">
          <EmptyState title="No messages yet">Sign-up confirmations, password resets and invitations land here.</EmptyState>
        </section>
      )}
      {data?.map((m) => {
        const link = appLink(m.text);
        return (
          <article key={m.id} className="card stack" style={{ gap: 10 }}>
            <div className="row" style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
              <b>{m.subject}</b>
              <span className="small muted">{timeAgo(m.createdAt)}</span>
            </div>
            <span className="small muted">To {m.to}</span>
            <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', margin: 0, fontFamily: 'inherit', color: 'var(--muted)' }}>{m.text}</pre>
            {link && (
              <Link href={link} className="btn btn-primary btn-sm" style={{ alignSelf: 'flex-start' }}>
                {link.startsWith('/invite/') ? 'Open the invitation' : link.startsWith('/reset-password') ? 'Choose a new password' : 'Confirm email'}
              </Link>
            )}
          </article>
        );
      })}
    </div>
  );
}
