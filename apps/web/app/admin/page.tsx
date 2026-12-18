'use client';

import { useState } from 'react';
import { useSession } from '@/components/session';
import { EmptyState, ErrorNote, Loading, PageHead, useAction, useLoad } from '@/components/ui';
import { api } from '@/lib/api';
import { formatDate, money } from '@/lib/format';
import type { AdminOrg, AdminStats, AdminUser } from '@/lib/types';

const PLAN_CHIP = { free: 'chip', pro: 'chip chip-acc', business: 'chip chip-ok' } as const;

export default function AdminPage() {
  const { me } = useSession();
  const [tab, setTab] = useState<'workspaces' | 'people'>('workspaces');
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const allowed = me.user.isPlatformAdmin;
  const stats = useLoad(() => (allowed ? api<AdminStats>('/admin/stats') : Promise.resolve(undefined)), [allowed]);
  const orgs = useLoad(() => (allowed ? api<AdminOrg[]>(`/admin/orgs?q=${encodeURIComponent(search)}`) : Promise.resolve([])), [allowed, search]);
  const users = useLoad(
    () => (allowed && tab === 'people' ? api<AdminUser[]>(`/admin/users?q=${encodeURIComponent(search)}`) : Promise.resolve([])),
    [allowed, tab, search],
  );
  const action = useAction();

  if (!allowed) {
    return (
      <div className="card">
        <h2>Not available</h2>
        <p className="muted" style={{ marginTop: 8 }}>
          The admin panel is only for the platform&apos;s own team.
        </p>
      </div>
    );
  }

  async function toggle(o: AdminOrg) {
    const verb = o.suspended ? 'unsuspend' : 'suspend';
    const warning = o.suspended
      ? `Restore ${o.name}? Its members can make changes again.`
      : `Suspend ${o.name}? Its ${o.members} members keep read access but can't change anything. Billing in Stripe is not paused.`;
    if (!confirm(warning)) return;
    if (await action.run(() => api(`/admin/orgs/${o.id}/${verb}`, { method: 'POST' }))) await Promise.all([orgs.reload(), stats.reload()]);
  }

  const s = stats.data;

  return (
    <div className="stack" style={{ gap: 24 }}>
      <PageHead eyebrow="Platform" title="Admin panel">
        Every workspace on this deployment. Actions here are recorded in that workspace&apos;s activity log.
      </PageHead>
      <ErrorNote error={stats.error ?? orgs.error ?? users.error ?? action.error} />
      {!s ? (
        <Loading />
      ) : (
        <div className="grid">
          <div className="card stat">
            <span className="small muted">Estimated monthly revenue</span>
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
          </div>
        </div>
      )}

      <section className="card card-flush">
        <div className="card-head">
          <div className="row" role="tablist" aria-label="Show">
            <button role="tab" aria-selected={tab === 'workspaces'} className={tab === 'workspaces' ? 'btn btn-sm btn-primary' : 'btn btn-sm'} onClick={() => setTab('workspaces')}>
              Workspaces
            </button>
            <button role="tab" aria-selected={tab === 'people'} className={tab === 'people' ? 'btn btn-sm btn-primary' : 'btn btn-sm'} onClick={() => setTab('people')}>
              People
            </button>
          </div>
          <form
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              setSearch(q.trim());
            }}
          >
            <input aria-label="Search by name or email" placeholder="Search by name or email" value={q} onChange={(e) => setQ(e.target.value)} className="input search-input" />
          </form>
        </div>
        <div className="table-wrap">
          {tab === 'workspaces' ? (
            <table className="table table-stack">
              <thead>
                <tr>
                  <th scope="col">Workspace</th>
                  <th scope="col">Plan</th>
                  <th scope="col">Members</th>
                  <th scope="col">Created</th>
                  <th scope="col">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {orgs.data?.map((o) => (
                  <tr key={o.id}>
                    <td className="cell-lead">
                      <b>{o.name}</b>
                      <span className="small muted" style={{ display: 'block' }}>
                        {o.ownerEmail ?? 'No owner'}
                      </span>
                    </td>
                    <td data-label="Plan">
                      <span className={PLAN_CHIP[o.plan]}>{o.plan[0].toUpperCase() + o.plan.slice(1)}</span>{' '}
                      {o.status === 'past_due' && <span className="chip chip-bad">Payment failed</span>}
                      {o.suspended && <span className="chip chip-warn">Suspended</span>}
                    </td>
                    <td data-label="Members">{o.members}</td>
                    <td className="small muted" data-label="Created">{formatDate(o.createdAt)}</td>
                    <td className="cell-actions">
                      <button className={o.suspended ? 'btn btn-sm' : 'btn btn-sm btn-danger'} onClick={() => toggle(o)} disabled={action.busy}>
                        {o.suspended ? 'Unsuspend' : 'Suspend'}
                      </button>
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
                {users.data?.map((u) => (
                  <tr key={u.id}>
                    <td className="cell-lead">
                      <b>{u.name}</b> {u.platformAdmin && <span className="chip chip-acc">Admin</span>}
                    </td>
                    <td data-label="Email">
                      {u.email} {!u.verified && <span className="chip chip-warn">Unconfirmed</span>}
                    </td>
                    <td data-label="Workspaces">{u.workspaces}</td>
                    <td className="small muted" data-label="Joined">{formatDate(u.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {((tab === 'workspaces' && orgs.data?.length === 0) || (tab === 'people' && users.data?.length === 0)) && (
            <EmptyState title="Nothing matches that search">Try part of a name or an email address.</EmptyState>
          )}
        </div>
      </section>
    </div>
  );
}
