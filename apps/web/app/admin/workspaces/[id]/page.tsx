'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { AdminOnly, PLAN_CHIP, planTitle } from '@/components/admin';
import { useFeedback } from '@/components/feedback';
import { useSession } from '@/components/session';
import { Avatar, ErrorNote, Field, fieldAria, fieldError, formError, Loading, PageHead, useAction, useLoad } from '@/components/ui';
import { api } from '@/lib/api';
import { actorName, describeActivity, formatDate, plural, roleLabel, timeAgo } from '@/lib/format';
import type { AdminOrgDetail } from '@/lib/types';

export default function AdminWorkspacePage() {
  const { me } = useSession();
  const { confirm, toast } = useFeedback();
  const { id } = useParams<{ id: string }>();
  const allowed = me.user.isPlatformAdmin;
  const org = useLoad(() => (allowed ? api<AdminOrgDetail>(`/admin/orgs/${id}`) : Promise.resolve(undefined)), [allowed, id]);
  const [reason, setReason] = useState('');
  const action = useAction();

  if (!allowed) return <AdminOnly />;
  const o = org.data;

  async function suspend(e: FormEvent) {
    e.preventDefault();
    if (!o) return;
    const ok = await confirm({
      title: `Suspend ${o.name}?`,
      body: `Its ${plural(o.members.length, 'member')} can still read everything but can't change anything, and they'll see your reason. Billing is not paused.`,
      confirmLabel: 'Suspend workspace',
      danger: true,
    });
    if (!ok) return;
    if (await action.run(() => api(`/admin/orgs/${o.id}/suspend`, { body: { reason: reason.trim() } }))) {
      setReason('');
      await org.reload();
      toast(`${o.name} is suspended.`);
    }
  }

  async function restore() {
    if (!o) return;
    const ok = await confirm({ title: `Restore ${o.name}?`, body: 'Its members can make changes again straight away.', confirmLabel: 'Restore workspace' });
    if (!ok) return;
    if (await action.run(() => api(`/admin/orgs/${o.id}/unsuspend`, { method: 'POST' }))) {
      await org.reload();
      toast(`${o.name} is restored.`);
    }
  }

  const reasonError = fieldError(action.error, 'reason');

  return (
    <div className="stack" style={{ gap: 24 }}>
      <Link className="back-link" href="/admin">
        ← All workspaces
      </Link>
      <ErrorNote error={org.error} />
      {!o ? (
        !org.error && <Loading />
      ) : (
        <>
          <PageHead eyebrow="Workspace" title={o.name}>
            <span className={PLAN_CHIP[o.plan]}>{planTitle(o.plan)}</span> {o.suspended && <span className="chip chip-warn">Suspended</span>}
          </PageHead>
          <div className="split">
            <div className="main stack" style={{ gap: 16 }}>
              <section className="card card-flush">
                <div className="card-head">
                  <h2>Members</h2>
                  <span className="small muted">{plural(o.members.length, 'person', 'people')}</span>
                </div>
                <ul className="list" style={{ padding: '0 20px' }}>
                  {o.members.map((m) => (
                    <li key={m.userId}>
                      <Avatar name={m.name} />
                      <span style={{ flex: 1 }}>
                        <Link href={`/admin/people/${m.userId}`}>
                          <b>{m.name}</b>
                        </Link>
                        <span className="small muted" style={{ display: 'block' }}>
                          {m.email}
                        </span>
                      </span>
                      <span className="chip">{roleLabel(m.role)}</span>
                    </li>
                  ))}
                </ul>
              </section>
              <section className="card card-flush">
                <div className="card-head">
                  <h2>Recent activity</h2>
                </div>
                {o.activity.length === 0 ? (
                  <p className="small muted" style={{ padding: '0 20px 20px' }}>
                    Nothing yet.
                  </p>
                ) : (
                  <ul className="list" style={{ padding: '0 20px' }}>
                    {o.activity.map((e) => (
                      <li key={e.id}>
                        <Avatar name={actorName(e)} system={!e.actor} />
                        <span style={{ flex: 1 }}>{describeActivity(e)}</span>
                        <time className="small muted" dateTime={e.createdAt}>
                          {timeAgo(e.createdAt)}
                        </time>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
            <aside className="side">
              <section className="card stack" style={{ gap: 10 }}>
                <h2>Details</h2>
                <dl className="facts">
                  <dt>Created</dt>
                  <dd>{formatDate(o.createdAt)}</dd>
                  <dt>Address</dt>
                  <dd>
                    <code>{o.slug}</code>
                  </dd>
                  <dt>Billing</dt>
                  <dd>
                    {o.status ?? 'No subscription'}
                    {o.currentPeriodEnd && `, ${o.cancelAtPeriodEnd ? 'ends' : 'renews'} ${formatDate(o.currentPeriodEnd)}`}
                  </dd>
                  <dt>Customer</dt>
                  <dd>{o.billingCustomer ? <code>{o.billingCustomer}</code> : 'None'}</dd>
                </dl>
              </section>
              <section className="card stack danger-zone" style={{ gap: 12 }}>
                <h2>{o.suspended ? 'Suspended' : 'Suspend'}</h2>
                <ErrorNote error={formError(action.error)} />
                {o.suspended ? (
                  <>
                    <p className="small">
                      Since {o.suspendedAt ? formatDate(o.suspendedAt) : 'earlier'}.{' '}
                      {o.suspensionReason ? <>Reason members see: &quot;{o.suspensionReason}&quot;</> : 'No reason was given.'}
                    </p>
                    <button className="btn" onClick={restore} disabled={action.busy}>
                      Restore workspace
                    </button>
                  </>
                ) : (
                  <form className="stack" onSubmit={suspend} noValidate style={{ gap: 10 }}>
                    <Field label="Reason" id="suspend-reason" error={reasonError} hint={reasonError ? undefined : 'Members see this, so write it for them.'}>
                      <textarea
                        {...fieldAria('suspend-reason', reasonError, true)}
                        rows={3}
                        maxLength={300}
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        placeholder="For example: unpaid invoice since March. Email billing@ to sort it out."
                      />
                    </Field>
                    <button className="btn btn-danger" disabled={action.busy || reason.trim().length < 3}>
                      Suspend workspace
                    </button>
                  </form>
                )}
              </section>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}
