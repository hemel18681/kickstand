'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { NoWorkspace } from '@/components/app-shell';
import { useSession } from '@/components/session';
import { Avatar, EmptyState, ErrorNote, fieldError, Loading, Meter, PageHead, useAction, useLoad } from '@/components/ui';
import { VerifyBanner } from '@/components/verify-banner';
import { api, ApiError } from '@/lib/api';
import { formatDate, invitableRoles, memberActions, roleLabel, timeAgo } from '@/lib/format';
import type { BillingSummary, Invitation, Member, Role } from '@/lib/types';

const ROLE_HELP: Record<Role, string> = {
  owner: 'Everything, including billing, changing roles and making other owners.',
  admin: 'Invites people, removes members, renames the workspace and reads the activity log. No billing.',
  member: 'Uses the product and sees who else is on the team.',
};

export default function TeamPage() {
  const { me, workspace, refresh } = useSession();
  const orgId = workspace?.id;
  const members = useLoad(() => (orgId ? api<Member[]>(`/orgs/${orgId}/members`) : Promise.resolve([])), [orgId]);
  const canManage = workspace?.role === 'owner' || workspace?.role === 'admin';
  const invites = useLoad(() => (orgId && canManage ? api<Invitation[]>(`/orgs/${orgId}/invitations`) : Promise.resolve([])), [orgId, canManage]);
  const billing = useLoad(() => (orgId ? api<BillingSummary>(`/orgs/${orgId}/billing`) : Promise.resolve(undefined)), [orgId]);
  const action = useAction();

  const roles = workspace ? invitableRoles(workspace.role) : [];
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('member');
  const [notice, setNotice] = useState('');
  const invite = useAction();

  if (!workspace || !orgId) return <NoWorkspace />;
  const owners = members.data?.filter((m) => m.role === 'owner').length ?? 0;

  async function reloadAll() {
    await Promise.all([members.reload(), invites.reload(), billing.reload()]);
  }

  async function sendInvite(e: FormEvent) {
    e.preventDefault();
    setNotice('');
    const ok = await invite.run(() => api(`/orgs/${orgId}/invitations`, { body: { email, role } }));
    if (ok) {
      setNotice(`Invitation sent to ${email}.`);
      setEmail('');
      await reloadAll();
    }
  }

  async function changeRole(m: Member, next: Role) {
    if (next === m.role) return;
    if (next === 'owner' && !confirm(`Make ${m.name} an owner? Owners can manage billing and remove anyone, including you.`)) return;
    if (await action.run(() => api(`/orgs/${orgId}/members/${m.userId}`, { method: 'PATCH', body: { role: next } }))) await reloadAll();
  }

  async function remove(m: Member) {
    const self = m.userId === me.user.id;
    const question = self ? `Leave ${workspace!.name}? You'll need a new invitation to come back.` : `Remove ${m.name} from ${workspace!.name}?`;
    if (!confirm(question)) return;
    const ok = await action.run(() => api(`/orgs/${orgId}/members/${m.userId}`, { method: 'DELETE' }));
    if (!ok) return;
    if (self) await refresh();
    else await reloadAll();
  }

  async function revoke(inv: Invitation) {
    if (!confirm(`Cancel the invitation to ${inv.email}?`)) return;
    if (await action.run(() => api(`/orgs/${orgId}/invitations/${inv.id}`, { method: 'DELETE' }))) await reloadAll();
  }

  const seatError = invite.error instanceof ApiError && invite.error.status === 402;

  return (
    <div className="stack" style={{ gap: 24 }}>
      <VerifyBanner />
      <PageHead eyebrow={workspace.name} title="Team">
        {canManage ? 'Invite people and decide what each of them can do.' : 'The people in this workspace.'}
      </PageHead>
      <ErrorNote error={action.error ?? members.error} />

      <div className="split">
        <div className="main stack" style={{ gap: 16 }}>
          {canManage && (
            <form className="card stack" onSubmit={sendInvite} noValidate style={{ gap: 14 }}>
              <h2>Invite someone</h2>
              {notice && (
                <div className="notice notice-ok" role="status">
                  {notice}
                </div>
              )}
              {seatError ? (
                <div className="notice notice-warn" role="alert">
                  {(invite.error as Error).message} {workspace.role === 'owner' && <Link href="/app/billing">Upgrade your plan</Link>}
                </div>
              ) : (
                !fieldError(invite.error, 'email') && <ErrorNote error={invite.error} />
              )}
              <div className="row">
                <label className="field" style={{ flex: '2 1 240px' }}>
                  Email
                  <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@company.com" aria-invalid={!!fieldError(invite.error, 'email')} />
                  {fieldError(invite.error, 'email') && <span className="error">{fieldError(invite.error, 'email')}</span>}
                </label>
                <label className="field" style={{ flex: '1 1 140px' }}>
                  Role
                  <select value={role} onChange={(e) => setRole(e.target.value as Role)}>
                    {roles.map((r) => (
                      <option key={r} value={r}>
                        {roleLabel(r)}
                      </option>
                    ))}
                  </select>
                </label>
                <button className="btn btn-primary" disabled={invite.busy || !email}>
                  {invite.busy ? 'Sending…' : 'Send invitation'}
                </button>
              </div>
            </form>
          )}

          <section className="card card-flush">
            <div className="card-head">
              <h2>Members</h2>
              {members.data && <span className="small muted">{members.data.length} people</span>}
            </div>
            {!members.data ? (
              <div style={{ padding: 20 }}>
                <Loading />
              </div>
            ) : (
              <div className="table-wrap">
                <table className="table table-stack">
                  <thead>
                    <tr>
                      <th scope="col">Person</th>
                      <th scope="col">Role</th>
                      <th scope="col">Joined</th>
                      <th scope="col">
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {members.data.map((m) => {
                      const self = m.userId === me.user.id;
                      const can = memberActions(workspace.role, m.role, self, owners);
                      return (
                        <tr key={m.userId}>
                          <td className="cell-lead">
                            <span className="person">
                              <Avatar name={m.name} accent={self} />
                              <span>
                                <b>
                                  {m.name}
                                  {self && <span className="muted"> (you)</span>}
                                </b>
                                <span className="small muted">{m.email}</span>
                              </span>
                            </span>
                          </td>
                          <td data-label="Role">
                            {can.changeRole ? (
                              <select aria-label={`Role for ${m.name}`} value={m.role} onChange={(e) => changeRole(m, e.target.value as Role)} disabled={action.busy}>
                                {(['owner', 'admin', 'member'] as Role[]).map((r) => (
                                  <option key={r} value={r}>
                                    {roleLabel(r)}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span className={m.role === 'owner' ? 'chip chip-acc' : 'chip'} title={can.lastOwner ? 'The last owner keeps this role' : undefined}>
                                {roleLabel(m.role)}
                              </span>
                            )}
                          </td>
                          <td className="small muted" data-label="Joined">{formatDate(m.joinedAt)}</td>
                          <td className="cell-actions">
                            {can.remove && (
                              <button className="btn btn-sm btn-danger" onClick={() => remove(m)} disabled={action.busy}>
                                {self ? 'Leave' : 'Remove'}
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {canManage && (
            <section className="card card-flush">
              <div className="card-head">
                <h2>Pending invitations</h2>
              </div>
              {!invites.data ? (
                <div style={{ padding: 20 }}>
                  <Loading />
                </div>
              ) : invites.data.length === 0 ? (
                <EmptyState title="No one is waiting to join">Invitations you send show here until they&apos;re accepted.</EmptyState>
              ) : (
                <ul className="list list-wrap" style={{ padding: '0 20px' }}>
                  {invites.data.map((inv) => (
                    <li key={inv.id}>
                      <span style={{ flex: 1 }}>
                        <b>{inv.email}</b>
                        <span className="small muted" style={{ display: 'block' }}>
                          {roleLabel(inv.role)}, sent {timeAgo(inv.createdAt)}
                          {inv.invitedBy && ` by ${inv.invitedBy}`}
                        </span>
                      </span>
                      {inv.expired ? <span className="chip chip-warn">Expired</span> : <span className="small muted">Expires {formatDate(inv.expiresAt)}</span>}
                      <button className="btn btn-sm" onClick={() => revoke(inv)} disabled={action.busy}>
                        {inv.expired ? 'Remove' : 'Cancel'}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>

        <aside className="side">
          {billing.data && (
            <section className="card stack" style={{ gap: 10 }}>
              <h2>Seats</h2>
              <p>
                <b>
                  {billing.data.seats.used} of {billing.data.seats.limit}
                </b>{' '}
                <span className="muted">on {billing.data.plan.name}</span>
              </p>
              <Meter used={billing.data.seats.used} limit={billing.data.seats.limit} label="Seats used" />
              <p className="small muted">Pending invitations count as seats until they&apos;re accepted or cancelled.</p>
            </section>
          )}
          <section className="card stack" style={{ gap: 12 }}>
            <h2>What each role can do</h2>
            {(['owner', 'admin', 'member'] as Role[]).map((r) => (
              <div key={r}>
                <b>{roleLabel(r)}</b>
                <p className="small muted">{ROLE_HELP[r]}</p>
              </div>
            ))}
          </section>
        </aside>
      </div>
    </div>
  );
}
