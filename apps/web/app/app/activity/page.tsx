'use client';

import { useState } from 'react';
import { NoWorkspace } from '@/components/app-shell';
import { useSession } from '@/components/session';
import { Avatar, EmptyState, ErrorNote, Loading, PageHead, useAction, useLoad } from '@/components/ui';
import { api } from '@/lib/api';
import { describeActivity, timeAgo } from '@/lib/format';
import type { AuditEntry } from '@/lib/types';

const PAGE = 50;

export default function ActivityPage() {
  const { workspace } = useSession();
  const orgId = workspace?.id;
  const first = useLoad(() => (orgId ? api<AuditEntry[]>(`/orgs/${orgId}/audit-logs?limit=${PAGE}`) : Promise.resolve([])), [orgId]);
  const [older, setOlder] = useState<AuditEntry[]>([]);
  const [done, setDone] = useState(false);
  const more = useAction();

  if (!workspace || !orgId) return <NoWorkspace />;
  const entries = [...(first.data ?? []), ...older];

  async function loadMore() {
    const last = entries[entries.length - 1];
    if (!last) return;
    await more.run(async () => {
      const page = await api<AuditEntry[]>(`/orgs/${orgId}/audit-logs?limit=${PAGE}&before=${encodeURIComponent(last.createdAt)}`);
      setOlder((o) => [...o, ...page]);
      if (page.length < PAGE) setDone(true);
    });
  }

  return (
    <div className="stack" style={{ gap: 24 }}>
      <PageHead eyebrow={workspace.name} title="Activity">
        Every change to members, roles, billing and settings.{workspace.plan === 'free' && ' The Free plan shows the last 30 days.'}
      </PageHead>
      <ErrorNote error={first.error ?? more.error} />
      <section className="card card-flush">
        {!first.data ? (
          <div style={{ padding: 20 }}>
            <Loading />
          </div>
        ) : entries.length === 0 ? (
          <EmptyState title="Nothing has happened yet">Invitations, role changes, plan changes and settings show up here with who did them and when.</EmptyState>
        ) : (
          <ul className="list" style={{ padding: '0 20px' }}>
            {entries.map((e) => (
              <li key={e.id}>
                <Avatar name={e.actor?.name ?? 'System'} />
                <span style={{ flex: 1 }}>{describeActivity(e)}</span>
                <time className="small muted" dateTime={e.createdAt} title={new Date(e.createdAt).toLocaleString()}>
                  {timeAgo(e.createdAt)}
                </time>
              </li>
            ))}
          </ul>
        )}
      </section>
      {first.data && first.data.length === PAGE && !done && (
        <button className="btn" style={{ alignSelf: 'center' }} onClick={loadMore} disabled={more.busy}>
          {more.busy ? 'Loading…' : 'Show older'}
        </button>
      )}
    </div>
  );
}
