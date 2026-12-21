'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { AdminOnly, PLAN_CHIP, planTitle } from '@/components/admin';
import { useSession } from '@/components/session';
import { EmptyState, ErrorNote, Loading, PageHead, Tabs, useLoad } from '@/components/ui';
import { api } from '@/lib/api';
import { formatDate, money, plural } from '@/lib/format';
import type { AdminOrg, AdminStats, AdminUser, Paged } from '@/lib/types';

type Tab = 'workspaces' | 'people';

function Pager({ page, total, pageSize, onPage }: { page: number; total: number; pageSize: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  return (
    <nav className="pager" aria-label="Pages">
      <button className="btn btn-sm" onClick={() => onPage(page - 1)} disabled={page <= 1}>
        Previous
      </button>
      <span className="small muted">
        Page {page} of {pages}
      </span>
      <button className="btn btn-sm" onClick={() => onPage(page + 1)} disabled={page >= pages}>
        Next
      </button>
    </nav>
  );
}

function Admin() {
  const { me } = useSession();
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const tab: Tab = params.get('tab') === 'people' ? 'people' : 'workspaces';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const search = params.get('q') ?? '';
  const [typed, setTyped] = useState(search);
  const allowed = me.user.isPlatformAdmin;

  /** Keeps the tab, search and page in the address, so Back and a reload land in the same place. */
  function go(next: { tab?: Tab; page?: number; q?: string }) {
    const p = new URLSearchParams();
    const t = next.tab ?? tab;
    const q = next.q ?? search;
    if (t !== 'workspaces') p.set('tab', t);
    if (q) p.set('q', q);
    const n = next.page ?? page;
    if (n > 1) p.set('page', String(n));
    const s = p.toString();
    router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false });
  }

  // Search as you type, after a short pause.
  useEffect(() => {
    if (typed.trim() === search) return;
    const t = window.setTimeout(() => go({ q: typed.trim(), page: 1 }), 350);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typed]);

  const stats = useLoad(() => (allowed ? api<AdminStats>('/admin/stats') : Promise.resolve(undefined)), [allowed]);
  const qs = `q=${encodeURIComponent(search)}&page=${page}`;
  const orgs = useLoad(
    () => (allowed && tab === 'workspaces' ? api<Paged<AdminOrg>>(`/admin/orgs?${qs}`) : Promise.resolve(undefined)),
    [allowed, tab, qs],
  );
  const users = useLoad(
    () => (allowed && tab === 'people' ? api<Paged<AdminUser>>(`/admin/users?${qs}`) : Promise.resolve(undefined)),
    [allowed, tab, qs],
  );

  if (!allowed) return <AdminOnly />;
  const s = stats.data;
  const list = tab === 'workspaces' ? orgs.data : users.data;

  return (
    <div className="stack" style={{ gap: 24 }}>
      <PageHead eyebrow="Platform" title="Admin panel">
        Every workspace on this server. What you change here is written to that workspace&apos;s activity log.
      </PageHead>
      <ErrorNote error={stats.error ?? orgs.error ?? users.error} />
      {!s ? (
        <Loading />
      ) : (
        <div className="grid stats-2">
          <div className="card stat">
            <span className="small muted">Monthly revenue (estimate)</span>
            <span className="value">{money(s.estimatedMrr)}</span>
            <span className="small muted">From list prices</span>
          </div>
          <div className="card stat">
            <span className="small muted">Workspaces</span>
            <span className="value">{s.workspaces}</span>
            <span className="small muted">
              {s.plans.pro} Pro, {s.plans.business} Business, {s.plans.free} Free
            </span>
          </div>
          <div className="card stat">
            <span className="small muted">People</span>
            <span className="value">{s.users}</span>
            <span className="small muted">{s.newUsers7d} new this week</span>
          </div>
          <div className="card stat">
            <span className="small muted">Suspended</span>
            <span className="value">{s.suspended}</span>
            <span className="small muted">{s.suspended ? 'Members can read but not change' : 'None right now'}</span>
          </div>
        </div>
      )}

      <section className="card card-flush">
        <div className="card-head" style={{ flexWrap: 'wrap', gap: 12 }}>
          <Tabs
            label="Show"
            value={tab}
            tabs={[
              { id: 'workspaces', label: 'Workspaces' },
              { id: 'people', label: 'People' },
            ]}
            onChange={(t) => go({ tab: t, page: 1 })}
          />
          <div role="search">
            <label className="sr-only" htmlFor="admin-search">
              Search {tab === 'workspaces' ? 'workspaces by name' : 'people by name or email'}
            </label>
            <input
              id="admin-search"
              type="search"
              className="search-input"
              placeholder={tab === 'workspaces' ? 'Search workspaces' : 'Search by name or email'}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
            />
          </div>
        </div>
        {list && (
          <p className="small muted" style={{ padding: '0 20px' }} aria-live="polite">
            {search ? `${plural(list.total, 'match', 'matches')} for "${search}"` : plural(list.total, tab === 'workspaces' ? 'workspace' : 'person', tab === 'workspaces' ? 'workspaces' : 'people')}
          </p>
        )}
        <div className="table-wrap">
          {!list ? (
            <div style={{ padding: 20 }}>
              <Loading />
            </div>
          ) : list.items.length === 0 ? (
            <EmptyState title="Nothing matches that search">Try part of a name or an email address.</EmptyState>
          ) : tab === 'workspaces' ? (
            <table className="table table-stack">
              <thead>
                <tr>
                  <th scope="col">Workspace</th>
                  <th scope="col">Plan</th>
                  <th scope="col">Members</th>
                  <th scope="col">Created</th>
                </tr>
              </thead>
              <tbody>
                {orgs.data!.items.map((o) => (
                  <tr key={o.id}>
                    <td className="cell-lead">
                      <Link href={`/admin/workspaces/${o.id}`}>
                        <b>{o.name}</b>
                      </Link>
                      <span className="small muted" style={{ display: 'block' }}>
                        {o.ownerEmail ?? 'No owner'}
                      </span>
                    </td>
                    <td data-label="Plan">
                      <span className={PLAN_CHIP[o.plan]}>{planTitle(o.plan)}</span> {o.status === 'past_due' && <span className="chip chip-bad">Payment failed</span>}{' '}
                      {o.suspended && <span className="chip chip-warn">Suspended</span>}
                    </td>
                    <td data-label="Members">{o.members}</td>
                    <td className="small muted" data-label="Created">
                      {formatDate(o.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className="table table-stack">
              <thead>
                <tr>
                  <th scope="col">Person</th>
                  <th scope="col">Email</th>
                  <th scope="col">Workspaces</th>
                  <th scope="col">Joined</th>
                </tr>
              </thead>
              <tbody>
                {users.data!.items.map((u) => (
                  <tr key={u.id}>
                    <td className="cell-lead">
                      <Link href={`/admin/people/${u.id}`}>
                        <b>{u.name}</b>
                      </Link>{' '}
                      {u.platformAdmin && <span className="chip chip-acc">Platform admin</span>}
                    </td>
                    <td data-label="Email">
                      {u.email} {!u.verified && <span className="chip chip-warn">Unconfirmed</span>}
                    </td>
                    <td data-label="Workspaces">{u.workspaces}</td>
                    <td className="small muted" data-label="Joined">
                      {formatDate(u.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        {list && <Pager page={list.page} total={list.total} pageSize={list.pageSize} onPage={(p) => go({ page: p })} />}
      </section>
    </div>
  );
}

export default function AdminPage() {
  return (
    <Suspense>
      <Admin />
    </Suspense>
  );
}
