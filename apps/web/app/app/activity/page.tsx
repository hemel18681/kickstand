'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { NoWorkspace } from '@/components/app-shell';
import { useSession } from '@/components/session';
import { Avatar, EmptyState, ErrorNote, Loading, PageHead, useAction, useLoad } from '@/components/ui';
import { api } from '@/lib/api';
import { actorName, describeActivity, timeAgo } from '@/lib/format';
import type { AuditEntry, AuditGroup, Member } from '@/lib/types';

const PAGE = 50;

const GROUPS: { id: AuditGroup | ''; label: string }[] = [
  { id: '', label: 'Everything' },
  { id: 'people', label: 'People' },
  { id: 'billing', label: 'Billing' },
  { id: 'workspace', label: 'Workspace' },
  { id: 'developers', label: 'Developers' },
];

/** The query string for the list and for the CSV download, so both always match. */
function filterQuery(group: string, actor: string, q: string): string {
  const params = new URLSearchParams();
  if (group) params.set('group', group);
  if (actor) params.set('actor', actor);
  if (q.trim()) params.set('q', q.trim());
  return params.toString();
}

export default function ActivityPage() {
  const { workspace } = useSession();
  const orgId = workspace?.id;
  const canSee = workspace?.role === 'owner' || workspace?.role === 'admin';
  const [group, setGroup] = useState<AuditGroup | ''>('');
  const [actor, setActor] = useState('');
  const [typed, setTyped] = useState('');
  const [q, setQ] = useState('');
  const query = filterQuery(group, actor, q);

  // Search waits until typing pauses, so each key press doesn't start a request.
  useEffect(() => {
    const t = window.setTimeout(() => setQ(typed), 300);
    return () => window.clearTimeout(t);
  }, [typed]);

  const first = useLoad(
    () => (orgId && canSee ? api<AuditEntry[]>(`/orgs/${orgId}/audit-logs?limit=${PAGE}${query ? `&${query}` : ''}`) : Promise.resolve([])),
    [orgId, canSee, query],
  );
  const members = useLoad(() => (orgId && canSee ? api<Member[]>(`/orgs/${orgId}/members`) : Promise.resolve([])), [orgId, canSee]);
  const [older, setOlder] = useState<AuditEntry[]>([]);
  const [done, setDone] = useState(false);
  const more = useAction();
  const marked = useRef(false);

  // A new filter starts the list again from the newest entry.
  useEffect(() => {
    setOlder([]);
    setDone(false);
  }, [query]);

  // Opening this page ticks "Look at the activity log" on the setup list.
  useEffect(() => {
    if (!orgId || !canSee || marked.current) return;
    marked.current = true;
    void api(`/orgs/${orgId}/setup`, { body: { step: 'activityViewed' } }).catch(() => undefined);
  }, [orgId, canSee]);

  const entries = useMemo(() => [...(first.data ?? []), ...older], [first.data, older]);

  if (!workspace || !orgId) return <NoWorkspace />;
  if (!canSee) {
    return (
      <div className="stack" style={{ gap: 24 }}>
        <PageHead eyebrow={workspace.name} title="Activity" />
        <EmptyState title="Only owners and admins can see the activity log" action={<Link className="btn" href="/app">Back to overview</Link>}>
          Ask an owner of {workspace.name} if you need to know who changed something.
        </EmptyState>
      </div>
    );
  }

  async function loadMore() {
    const last = entries[entries.length - 1];
    if (!last) return;
    await more.run(async () => {
      const page = await api<AuditEntry[]>(`/orgs/${orgId}/audit-logs?limit=${PAGE}&before=${encodeURIComponent(last.createdAt)}${query ? `&${query}` : ''}`);
      setOlder((o) => [...o, ...page]);
      if (page.length < PAGE) setDone(true);
    });
  }

  const filtered = !!query;
  const lastPageFull = (older.length ? older.length % PAGE === 0 : (first.data?.length ?? 0) === PAGE) && !done;

  return (
    <div className="stack" style={{ gap: 24 }}>
      <PageHead
        eyebrow={workspace.name}
        title="Activity"
        actions={
          <a className="btn btn-sm" href={`/api/orgs/${orgId}/audit-logs/export${query ? `?${query}` : ''}`} download>
            Download CSV
          </a>
        }
      >
        Every change to members, roles, billing and settings.{workspace.plan === 'free' && ' The Free plan shows the last 30 days.'}
      </PageHead>

      <div className="filters" role="search">
        <div className="tabs" role="group" aria-label="Kind of change">
          {GROUPS.map((g) => (
            <button key={g.id || 'all'} type="button" className="tab" aria-pressed={group === g.id} onClick={() => setGroup(g.id)}>
              {g.label}
            </button>
          ))}
        </div>
        <div className="filter-tools">
        <label className="sr-only" htmlFor="activity-actor">
          Who did it
        </label>
        <select id="activity-actor" className="select-sm" value={actor} onChange={(e) => setActor(e.target.value)}>
          <option value="">Anyone</option>
          {(members.data ?? []).map((m) => (
            <option key={m.userId} value={m.userId}>
              {m.name}
            </option>
          ))}
        </select>
        <label className="sr-only" htmlFor="activity-search">
          Search activity
        </label>
        <input
          id="activity-search"
          className="search-input"
          type="search"
          placeholder="Search by email, name or plan"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
        />
        </div>
      </div>

      <ErrorNote error={first.error ?? more.error} />
      <section className="card card-flush" aria-busy={!first.data}>
        {!first.data ? (
          <div style={{ padding: 20 }}>
            <Loading />
          </div>
        ) : entries.length === 0 ? (
          filtered ? (
            <EmptyState
              title="Nothing matches"
              action={
                <button
                  className="btn"
                  onClick={() => {
                    setGroup('');
                    setActor('');
                    setTyped('');
                    setQ('');
                  }}
                >
                  Clear the filters
                </button>
              }
            >
              Try another kind of change, another person or fewer words.
            </EmptyState>
          ) : (
            <EmptyState title="Nothing has happened yet">Invitations, role changes, plan changes and settings show up here with who did them and when.</EmptyState>
          )
        ) : (
          <ul className="list" style={{ padding: '0 20px' }}>
            {entries.map((e) => (
              <li key={e.id}>
                <Avatar name={actorName(e)} system={!e.actor} />
                <span style={{ flex: 1 }}>{describeActivity(e)}</span>
                <time className="small muted" dateTime={e.createdAt} title={new Date(e.createdAt).toLocaleString()}>
                  {timeAgo(e.createdAt)}
                </time>
              </li>
            ))}
          </ul>
        )}
      </section>
      {first.data && entries.length > 0 && lastPageFull && (
        <button className="btn" style={{ alignSelf: 'center' }} onClick={loadMore} disabled={more.busy}>
          {more.busy ? 'Loading…' : 'Show older'}
        </button>
      )}
    </div>
  );
}
