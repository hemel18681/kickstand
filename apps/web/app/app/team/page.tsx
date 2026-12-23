'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { NoWorkspace } from '@/components/app-shell';
import { useFeedback } from '@/components/feedback';
import { useSession } from '@/components/session';
import { Avatar, EmptyState, ErrorNote, fieldError, Loading, Meter, PageHead, Saved, useAction, useLoad } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { expiresLabel, formatDate, invitableRoles, memberActions, plural, roleLabel, sortMembers, timeAgo } from '@/lib/format';
import type { BillingSummary, Invitation, Member, Role } from '@/lib/types';

const ROLE_HELP: Record<Role, string> = {
  owner: 'Everything, including billing, changing roles and making other owners.',
  admin: 'Invites people, removes members, renames the workspace and reads the activity log. No billing.',
  member: 'Uses the product and sees who else is on the team.',
};

export default function TeamPage() {
  const { me, workspace, refresh } = useSession();
  const { confirm, toast } = useFeedback();
  const orgId = workspace?.id;
  const members = useLoad(() => (orgId ? api<Member[]>(`/orgs/${orgId}/members`) : Promise.resolve([])), [orgId]);
  const canManage = workspace?.role === 'owner' || workspace?.role === 'admin';
  const invites = useLoad(() => (orgId && canManage ? api<Invitation[]>(`/orgs/${orgId}/invitations`) : Promise.resolve([])), [orgId, canManage]);
  const billing = useLoad(() => (orgId ? api<BillingSummary>(`/orgs/${orgId}/billing`) : Promise.resolve(undefined)), [orgId]);
  const action = useAction();

  const roles = workspace ? invitableRoles(workspace.role) : [];
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('member');
  const [notice, setNotice] = useState<{ email: string; text: string } | null>(null);
  const [savedFor, setSavedFor] = useState<string | null>(null);
  const invite = useAction();

  useEffect(() => {
    if (!savedFor) return;
    const t = window.setTimeout(() => setSavedFor(null), 2500);
    return () => window.clearTimeout(t);
  }, [savedFor]);

  if (!workspace || !orgId) return <NoWorkspace />;
  const ws = workspace;
  const owners = members.data?.filter((m) => m.role === 'owner').length ?? 0;
  const seatsFull = billing.data ? billing.data.seats.used >= billing.data.seats.limit : false;

  async function reloadAll() {
    await Promise.all([members.reload(), invites.reload(), billing.reload()]);
  }

  async function sendInvite(e: FormEvent) {
    e.preventDefault();
    setNotice(null);
    const to = email.trim();
    const ok = await invite.run(() => api(`/orgs/${orgId}/invitations`, { body: { email: to, role } }));
    if (ok) {
      setNotice({ email: to.toLowerCase(), text: `Invitation sent to ${to}. It works for 7 days.` });
      setEmail('');
      await reloadAll();
    }
  }

  async function changeRole(m: Member, next: Role) {
    if (next === m.role) return;
    if (next === 'owner') {
      const ok = await confirm({
        title: `Make ${m.name} an owner?`,
        body: 'Owners manage billing, change anyone’s role and can remove anyone, including you.',
        confirmLabel: 'Make owner',
      });
      if (!ok) return;
    }
    if (await action.run(() => api(`/orgs/${orgId}/members/${m.userId}`, { method: 'PATCH', body: { role: next } }))) {
      setSavedFor(m.userId);
      await reloadAll();
    }
  }

  async function remove(m: Member) {
    const self = m.userId === me.user.id;
    const ok = await confirm(
      self
        ? {
            title: `Leave ${ws.name}?`,
            body: 'You lose access straight away. Someone will need to invite you again to come back.',
            confirmLabel: 'Leave workspace',
            danger: true,
          }
        : {
            title: `Remove ${m.name}?`,
            body: `${m.name} loses access to ${ws.name} straight away. Their past activity stays in the log.`,
            confirmLabel: 'Remove',
            danger: true,
          },
    );
    if (!ok) return;
    const done = await action.run(() => api(`/orgs/${orgId}/members/${m.userId}`, { method: 'DELETE' }));
    if (!done) return;
    if (self) {
      await refresh();
      return;
    }
    await reloadAll();
    toast(`${m.name} was removed.`, {
      undo: m.role === 'owner' && ws.role !== 'owner' ? undefined : () => reinvite(m.email, m.role),
      undoLabel: 'Invite again',
    });
  }

  async function reinvite(to: string, r: Role) {
    try {
      await api(`/orgs/${orgId}/invitations`, { body: { email: to, role: r } });
      toast(`A new invitation went to ${to}.`);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'That didn’t work.', { tone: 'bad' });
    }
    await reloadAll();
  }

  async function revoke(inv: Invitation) {
    const ok = inv.expired
      ? true
      : await confirm({
          title: `Cancel the invitation to ${inv.email}?`,
          body: 'The link in their email stops working. You can invite them again later.',
          confirmLabel: 'Cancel invitation',
          cancelLabel: 'Keep it',
          danger: true,
        });
    if (!ok) return;
    if (!(await action.run(() => api(`/orgs/${orgId}/invitations/${inv.id}`, { method: 'DELETE' })))) return;
    if (notice?.email === inv.email.toLowerCase()) setNotice(null);
    await reloadAll();
    toast(inv.expired ? `Removed the expired invitation to ${inv.email}.` : `Cancelled the invitation to ${inv.email}.`, {
      undo: inv.expired ? undefined : () => reinvite(inv.email, inv.role),
    });
  }

  async function resend(inv: Invitation) {
    if (await action.run(() => api(`/orgs/${orgId}/invitations/${inv.id}/resend`, { body: { sendEmail: true } }))) {
      toast(`Sent the invitation to ${inv.email} again. The new link works for 7 days.`);
      await invites.reload();
    }
  }

  /** Makes a fresh link and copies it, for people who'd rather send it themselves. The old link stops working. */
  async function copyLink(inv: Invitation) {
    let url = '';
    const ok = await action.run(async () => {
      const res = await api<{ url: string }>(`/orgs/${orgId}/invitations/${inv.id}/resend`, { body: { sendEmail: false } });
      url = res.url;
    });
    if (!ok || !url) return;
    try {
      await navigator.clipboard.writeText(url);
      toast(`Copied a new invitation link for ${inv.email}. Any older link stops working.`);
    } catch {
      window.prompt(`Invitation link for ${inv.email}:`, url);
    }
    await invites.reload();
  }

  const seatError = invite.error instanceof ApiError && invite.error.status === 402;
  const list = members.data ? sortMembers(members.data) : undefined;
  const sendDisabledWhy = !email.trim() ? 'Type an email address first.' : seatsFull ? 'Every seat on your plan is taken.' : '';

  return (
    <div className="stack" style={{ gap: 24 }}>
      <PageHead eyebrow={ws.name} title="Team">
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
                  {notice.text}
                </div>
              )}
              {seatError || (seatsFull && billing.data) ? (
                <div className="notice notice-warn" role="alert">
                  {seatError
                    ? (invite.error as Error).message
                    : `All ${plural(billing.data!.seats.limit, 'seat')} on ${billing.data!.plan.name} are taken, counting pending invitations.`}{' '}
                  {ws.role === 'owner' ? <Link href="/app/billing">See bigger plans</Link> : 'Ask an owner to move to a bigger plan.'}
                </div>
              ) : (
                !fieldError(invite.error, 'email') && <ErrorNote error={invite.error} />
              )}
              <div className="row">
                <label className="field" style={{ flex: '2 1 240px' }}>
                  Email
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (invite.error) invite.setError(undefined);
                    }}
                    placeholder="name@company.com"
                    aria-invalid={!!fieldError(invite.error, 'email')}
                    aria-describedby={fieldError(invite.error, 'email') ? 'invite-email-error' : undefined}
                  />
                  {fieldError(invite.error, 'email') && (
                    <span className="error" id="invite-email-error">
                      {fieldError(invite.error, 'email')}
                    </span>
                  )}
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
                <button className="btn btn-primary" disabled={invite.busy || !!sendDisabledWhy} aria-describedby={sendDisabledWhy ? 'send-why' : undefined}>
                  {invite.busy ? 'Sending…' : 'Send invitation'}
                </button>
              </div>
              {seatsFull && email.trim() !== '' && (
                <p className="why-disabled" id="send-why">
                  {sendDisabledWhy}
                </p>
              )}
            </form>
          )}

          <section className="card card-flush">
            <div className="card-head">
              <h2>Members</h2>
              {list && <span className="small muted">{plural(list.length, 'person', 'people')}</span>}
            </div>
            {!list ? (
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
                    {list.map((m) => {
                      const self = m.userId === me.user.id;
                      const can = memberActions(ws.role, m.role, self, owners);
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
                              <span className="row" style={{ gap: 8, flexWrap: 'nowrap' }}>
                                <select
                                  className="select-sm"
                                  aria-label={`Role for ${m.name}`}
                                  value={m.role}
                                  onChange={(e) => changeRole(m, e.target.value as Role)}
                                  disabled={action.busy}
                                >
                                  {(['owner', 'admin', 'member'] as Role[]).map((r) => (
                                    <option key={r} value={r}>
                                      {roleLabel(r)}
                                    </option>
                                  ))}
                                </select>
                                <Saved show={savedFor === m.userId} />
                              </span>
                            ) : (
                              <span
                                className={m.role === 'owner' ? 'chip chip-acc' : 'chip'}
                                title={can.lastOwner ? 'The only owner keeps this role. Make someone else an owner first.' : undefined}
                              >
                                {roleLabel(m.role)}
                              </span>
                            )}
                          </td>
                          <td className="small muted nowrap" data-label="Joined">
                            {formatDate(m.joinedAt)}
                          </td>
                          <td className="cell-actions">
                            {can.remove ? (
                              <button className="btn btn-sm btn-danger" onClick={() => remove(m)} disabled={action.busy}>
                                {self ? 'Leave' : 'Remove'}
                              </button>
                            ) : self && can.lastOwner ? (
                              <span className="why-disabled">You&apos;re the only owner, so you can&apos;t leave yet.</span>
                            ) : null}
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
                {invites.data && invites.data.length > 0 && <span className="small muted">{plural(invites.data.length, 'invitation')}</span>}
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
                      <span style={{ flex: '1 1 220px' }}>
                        <b>{inv.email}</b>
                        <span className="small muted" style={{ display: 'block' }}>
                          {roleLabel(inv.role)}, sent {timeAgo(inv.createdAt)}
                          {inv.invitedBy && ` by ${inv.invitedBy}`}
                        </span>
                      </span>
                      {inv.expired ? <span className="chip chip-warn">Expired</span> : <span className="small muted">{expiresLabel(inv.expiresAt)}</span>}
                      <span className="row" style={{ gap: 6 }}>
                        <button className="btn btn-sm" onClick={() => resend(inv)} disabled={action.busy}>
                          {inv.expired ? 'Send a new link' : 'Send again'}
                        </button>
                        <button className="btn btn-sm" onClick={() => copyLink(inv)} disabled={action.busy}>
                          Copy link
                        </button>
                        <button className="btn btn-sm btn-danger" onClick={() => revoke(inv)} disabled={action.busy}>
                          {inv.expired ? 'Remove' : 'Cancel'}
                        </button>
                      </span>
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
              {seatsFull && ws.role === 'owner' && (
                <Link className="btn btn-sm" href="/app/billing">
                  Get more seats
                </Link>
              )}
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
