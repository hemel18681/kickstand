'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { NoWorkspace } from '@/components/app-shell';
import { useConfig } from '@/components/config';
import { useFeedback } from '@/components/feedback';
import { useSession } from '@/components/session';
import { Avatar, EmptyState, ErrorNote, Loading, Meter, PageHead, useAction, useLoad } from '@/components/ui';
import { api } from '@/lib/api';
import { describeActivity, formatDate, money, plural, timeAgo } from '@/lib/format';
import { inboxLabel } from '@/lib/nav';
import type { Overview, SetupStatus, SetupSteps } from '@/lib/types';

export default function DashboardPage() {
  const { me, workspace } = useSession();
  const { data, error, reload } = useLoad(() => (workspace ? api<Overview>(`/orgs/${workspace.id}`) : Promise.resolve(undefined)), [workspace?.id]);
  if (!workspace) return <NoWorkspace />;

  const firstName = me.user.name.split(' ')[0];
  const manager = workspace.role !== 'member';

  return (
    <div className="stack" style={{ gap: 24 }}>
      <PageHead
        eyebrow={workspace.name}
        title={`Good to see you, ${firstName}`}
        actions={
          manager && (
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
          {data.setup && !data.setup.hidden && <SetupCard orgId={workspace.id} setup={data.setup} owner={workspace.role === 'owner'} onChange={reload} />}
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
              <span className="small muted">{plural(data.pendingInvitations, 'pending invitation')}</span>
            </div>
            <div className="card stat">
              <span className="small muted">Plan</span>
              <span className="value">{data.billing.plan.name}</span>
              <span className="small muted">
                {data.billing.plan.priceMonthly > 0 ? `${money(data.billing.plan.priceMonthly)} a month` : 'Free forever'}
                {data.billing.currentPeriodEnd &&
                  (data.billing.cancelAtPeriodEnd ? `, ends ${formatDate(data.billing.currentPeriodEnd)}` : `, renews ${formatDate(data.billing.currentPeriodEnd)}`)}
              </span>
            </div>
          </div>

          {!manager ? (
            <section className="card">
              <h2>Your team</h2>
              <p className="muted" style={{ marginTop: 8 }}>
                You&apos;re a member of {workspace.name}. Owners and admins manage invitations, billing and the activity log.
              </p>
              <Link href="/app/team" className="btn" style={{ marginTop: 16 }}>
                See who&apos;s here
              </Link>
            </section>
          ) : (
            <section className="card card-flush">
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
                      <Avatar name={e.actor?.name ?? 'Kickstand'} system={!e.actor} />
                      <span style={{ flex: 1 }}>{describeActivity(e)}</span>
                      <span className="small muted">{timeAgo(e.createdAt)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
          {data.setup?.hidden && data.setup.done < data.setup.total && (
            <p className="small muted">
              The getting-started list is hidden.{' '}
              <button
                className="btn-link"
                onClick={async () => {
                  await api(`/orgs/${workspace.id}/setup`, { body: { step: 'shown' } });
                  await reload();
                }}
              >
                Show it again
              </button>
            </p>
          )}
        </>
      )}
    </div>
  );
}

/** The getting-started list for owners and admins. It works out what's done from the workspace itself and goes away once all of it is. */
function SetupCard({ orgId, setup, owner, onChange }: { orgId: string; setup: SetupStatus; owner: boolean; onChange: () => Promise<void> }) {
  const config = useConfig();
  const { toast } = useFeedback();
  const action = useAction();

  async function mark(step: 'planReviewed' | 'hidden') {
    if (await action.run(() => api(`/orgs/${orgId}/setup`, { body: { step } }))) {
      if (step === 'hidden') toast('Getting-started list hidden. You can show it again at the bottom of this page.');
      await onChange();
    }
  }

  const rows: { key: keyof SetupSteps; label: string; detail: string; action?: ReactNode }[] = [
    {
      key: 'emailConfirmed',
      label: 'Confirm your email',
      detail: 'Inviting people and upgrading wait for this.',
      action:
        config.inbox !== 'off' ? (
          <Link href="/app/inbox" className="btn btn-sm">
            Open {inboxLabel(config.inbox).toLowerCase()}
          </Link>
        ) : undefined,
    },
    {
      key: 'named',
      label: 'Name your workspace',
      detail: 'We called it after you when you signed up. Use your team or company name.',
      action: (
        <Link href="/app/settings?tab=workspace" className="btn btn-sm">
          Rename
        </Link>
      ),
    },
    {
      key: 'invited',
      label: 'Invite a teammate',
      detail: 'Pick their role when you invite them.',
      action: (
        <Link href="/app/team" className="btn btn-sm">
          Invite
        </Link>
      ),
    },
    {
      key: 'planPicked',
      label: 'Choose a plan',
      detail: owner ? 'Free covers 3 people. Upgrade, or keep Free.' : 'An owner of the workspace picks the plan.',
      action: owner ? (
        <span className="row" style={{ gap: 8 }}>
          <Link href="/app/billing" className="btn btn-sm">
            See plans
          </Link>
          <button className="btn btn-sm" onClick={() => mark('planReviewed')} disabled={action.busy}>
            Keep Free
          </button>
        </span>
      ) : undefined,
    },
    {
      key: 'activityViewed',
      label: 'Look at the activity log',
      detail: 'Every change is recorded with who made it.',
      action: (
        <Link href="/app/activity" className="btn btn-sm">
          Open
        </Link>
      ),
    },
  ];

  return (
    <section className="card stack" style={{ gap: 12 }} aria-labelledby="setup-title">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h2 id="setup-title">Get set up</h2>
          <p className="small muted">
            {setup.done} of {setup.total} done
          </p>
        </div>
        <button className="btn btn-sm" onClick={() => mark('hidden')} disabled={action.busy}>
          Hide this list
        </button>
      </div>
      <Meter used={setup.done} limit={setup.total} label={`${setup.done} of ${setup.total} set-up steps done`} />
      <ErrorNote error={action.error} />
      <ol className="setup-steps">
        {rows.map((r) => {
          const done = setup.steps[r.key];
          return (
            <li key={r.key}>
              <span className={done ? 'step-dot done' : 'step-dot'} aria-hidden="true">
                {done && (
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2">
                    <path d="M5 12.5l4.5 4.5L19 7.5" />
                  </svg>
                )}
              </span>
              <span style={{ flex: 1 }}>
                <b className={done ? 'muted' : undefined}>{r.label}</b>
                <span className="sr-only">{done ? ' (done)' : ' (to do)'}</span>
                {!done && <span className="small muted" style={{ display: 'block' }}>{r.detail}</span>}
              </span>
              {!done && r.action}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
