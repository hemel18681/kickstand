'use client';

import Link from 'next/link';
import { NoWorkspace } from '@/components/app-shell';
import { useSession } from '@/components/session';
import { Avatar, EmptyState, ErrorNote, Loading, Meter, PageHead, useLoad } from '@/components/ui';
import { VerifyBanner } from '@/components/verify-banner';
import { api } from '@/lib/api';
import { DEMO_MODE } from '@/lib/demo';
import { describeActivity, formatDate, money, timeAgo } from '@/lib/format';
import type { Overview } from '@/lib/types';

export default function DashboardPage() {
  const { me, workspace } = useSession();
  const { data, error } = useLoad(() => (workspace ? api<Overview>(`/orgs/${workspace.id}`) : Promise.resolve(undefined)), [workspace?.id]);
  if (!workspace) return <NoWorkspace />;

  const firstName = me.user.name.split(' ')[0];
  const steps = data
    ? [
        { done: me.user.emailVerified, label: 'Confirm your email', href: DEMO_MODE ? '/app/inbox' : '/app/settings' },
        { done: data.members + data.pendingInvitations > 1, label: 'Invite a teammate', href: '/app/team', show: workspace?.role !== 'member' },
        { done: data.plan !== 'free', label: 'Choose a paid plan', href: '/app/billing', show: workspace?.role === 'owner' },
      ].filter((s) => s.show !== false)
    : [];

  return (
    <div className="stack" style={{ gap: 24 }}>
      <VerifyBanner />
      {workspace.suspended && (
        <div className="notice notice-bad">This workspace is suspended. You can look around, but changes are turned off. Contact support to restore it.</div>
      )}
      <PageHead
        eyebrow={workspace.name}
        title={`Good to see you, ${firstName}`}
        actions={
          workspace.role !== 'member' && (
            <>
              <Link href="/app/team" className="btn btn-primary">
                Invite people
              </Link>
              {workspace.role === 'owner' && (
                <Link href="/app/billing" className="btn">
                  Manage billing
                </Link>
              )}
            </>
          )
        }
      >
        Here&apos;s how your workspace is doing.
      </PageHead>
      <ErrorNote error={error} />
      {!data ? (
        <Loading />
      ) : (
        <>
          {data.billing.status === 'past_due' && (
            <div className="notice notice-bad">
              <b>Your last payment didn&apos;t go through.</b> Update your card to keep {data.billing.plan.name}. <Link href="/app/billing">Open billing</Link>
            </div>
          )}
          <div className="grid">
            <div className="card stat">
              <span className="small muted">Seats used</span>
              <span className="value">
                {data.billing.seats.used} of {data.billing.seats.limit}
              </span>
              <Meter used={data.billing.seats.used} limit={data.billing.seats.limit} label="Seats used" />
            </div>
            <div className="card stat">
              <span className="small muted">Members</span>
              <span className="value">{data.members}</span>
              <span className="small muted">{data.pendingInvitations} pending invitations</span>
            </div>
            <div className="card stat">
              <span className="small muted">Plan</span>
              <span className="value">{data.billing.plan.name}</span>
              <span className="small muted">
                {data.billing.plan.priceMonthly > 0 ? `${money(data.billing.plan.priceMonthly)} a month` : 'Free forever'}
                {data.billing.currentPeriodEnd && `, renews ${formatDate(data.billing.currentPeriodEnd)}`}
              </span>
            </div>
          </div>

          <div className="split">
            {workspace.role === 'member' ? (
              <section className="card main">
                <h2>Your team</h2>
                <p className="muted" style={{ marginTop: 8 }}>
                  You&apos;re a member of {workspace.name}. Owners and admins manage invitations, billing and the activity log.
                </p>
                <Link href="/app/team" className="btn" style={{ marginTop: 16 }}>
                  See who&apos;s here
                </Link>
              </section>
            ) : (
            <section className="card card-flush main">
              <div className="card-head">
                <h2>Recent activity</h2>
                <Link href="/app/activity" className="btn btn-sm">
                  See all
                </Link>
              </div>
              {data.recentActivity.length === 0 ? (
                <EmptyState title="Nothing has happened yet">Changes to members, roles and billing show up here.</EmptyState>
              ) : (
                <ul className="list" style={{ padding: '0 20px' }}>
                  {data.recentActivity.map((e) => (
                    <li key={e.id}>
                      <Avatar name={e.actor?.name ?? 'System'} />
                      <span style={{ flex: 1 }}>{describeActivity(e)}</span>
                      <span className="small muted">{timeAgo(e.createdAt)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            )}
            <aside className="side">
              <section className="card">
                <h2>Get set up</h2>
                <ul className="list" style={{ marginTop: 8 }}>
                  {steps.map((s) => (
                    <li key={s.label}>
                      <span className={s.done ? 'chip chip-ok' : 'chip'}>{s.done ? 'Done' : 'To do'}</span>
                      {s.done ? <span className="muted">{s.label}</span> : <Link href={s.href}>{s.label}</Link>}
                    </li>
                  ))}
                </ul>
              </section>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}
