'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { NoWorkspace } from '@/components/app-shell';
import { useSession } from '@/components/session';
import { ErrorNote, Loading, Meter, PageHead, useAction, useLoad } from '@/components/ui';
import { VerifyBanner } from '@/components/verify-banner';
import { api } from '@/lib/api';
import { formatDate, money } from '@/lib/format';
import { PRICING } from '@/lib/plans';
import type { BillingSummary, PlanId } from '@/lib/types';

const STATUS: Record<string, { label: string; tone: string }> = {
  active: { label: 'Active', tone: 'chip-ok' },
  trialing: { label: 'Trial', tone: 'chip-acc' },
  past_due: { label: 'Payment failed', tone: 'chip-bad' },
  canceled: { label: 'Cancelled', tone: 'chip' },
};

function Billing() {
  const { workspace, me, refresh } = useSession();
  const router = useRouter();
  const params = useSearchParams();
  const orgId = workspace?.id;
  const summary = useLoad(() => (orgId ? api<BillingSummary>(`/orgs/${orgId}/billing`) : Promise.resolve(undefined)), [orgId]);
  const action = useAction();
  const returned = params.get('checkout');
  const [waiting, setWaiting] = useState(returned === 'success');

  // Stripe sends people back before its webhook may have arrived, so check a few times for the new plan.
  useEffect(() => {
    if (returned !== 'success' || !orgId) return;
    let tries = 0;
    const timer = setInterval(async () => {
      tries += 1;
      const next = await api<BillingSummary>(`/orgs/${orgId}/billing`).catch(() => undefined);
      if ((next && next.plan.id !== 'free') || tries >= 10) {
        clearInterval(timer);
        setWaiting(false);
        await Promise.all([summary.reload(), refresh()]);
        router.replace('/app/billing');
      }
    }, 1500);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [returned, orgId]);

  if (!workspace || !orgId) return <NoWorkspace />;
  const isOwner = workspace.role === 'owner';
  const data = summary.data;

  async function go(path: string, body?: unknown) {
    let url = '';
    const ok = await action.run(async () => {
      url = (await api<{ url: string }>(path, { method: 'POST', body })).url;
    });
    if (ok && url) window.location.assign(url);
  }

  const checkout = (plan: PlanId) => go(`/orgs/${orgId}/billing/checkout`, { plan });
  const portal = () => go(`/orgs/${orgId}/billing/portal`);
  const status = data?.status ? STATUS[data.status] : undefined;

  return (
    <div className="stack" style={{ gap: 24 }}>
      <VerifyBanner />
      <PageHead eyebrow={workspace.name} title="Billing">
        {isOwner ? 'Your plan, seats and payment details.' : 'Only owners can change the plan.'}
      </PageHead>
      {waiting && (
        <div className="notice notice-info" role="status">
          Payment received. Updating your plan…
        </div>
      )}
      {returned === 'cancelled' && <div className="notice notice-info">Checkout was cancelled. Nothing was charged.</div>}
      <ErrorNote error={action.error ?? summary.error} />
      {!data ? (
        <Loading />
      ) : (
        <>
          {data.status === 'past_due' && (
            <div className="notice notice-bad" role="alert">
              <b>Your last payment didn&apos;t go through.</b> Stripe will try again over the next few days. Update your card to keep {data.plan.name}.
              {isOwner && (
                <button className="btn btn-sm" style={{ marginLeft: 12 }} onClick={portal} disabled={action.busy}>
                  Update card
                </button>
              )}
            </div>
          )}
          <section className="card stack" style={{ gap: 16 }}>
            <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <span className="small muted">Current plan</span>
                <h2 style={{ fontSize: 28 }}>
                  {data.plan.name}{' '}
                  {status && (
                    <span className={`chip ${status.tone}`} style={{ verticalAlign: 'middle' }}>
                      {status.label}
                    </span>
                  )}
                </h2>
                <p className="muted">
                  {data.plan.priceMonthly > 0 ? `${money(data.plan.priceMonthly)} a month` : 'Free'}
                  {data.currentPeriodEnd && (data.cancelAtPeriodEnd ? `, ends ${formatDate(data.currentPeriodEnd)}` : `, renews ${formatDate(data.currentPeriodEnd)}`)}
                </p>
              </div>
              {isOwner && data.hasBillingAccount && (
                <button className="btn" onClick={portal} disabled={action.busy}>
                  {data.provider === 'fake' ? 'Manage subscription (demo)' : 'Manage in Stripe'}
                </button>
              )}
            </div>
            <div className="stack" style={{ gap: 8 }}>
              <span className="small muted">
                Seats: {data.seats.used} of {data.seats.limit} used, pending invitations included
              </span>
              <Meter used={data.seats.used} limit={data.seats.limit} label="Seats used" />
            </div>
          </section>

          <div className="tiers">
            {PRICING.map((p) => {
              const current = p.id === data.plan.id;
              // With an active subscription, plan changes go through the Stripe portal so proration is right.
              const viaPortal = data.hasBillingAccount && data.plan.id !== 'free';
              return (
                <div key={p.id} className={current ? 'tier featured' : 'tier'}>
                  <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                    <h3>{p.name}</h3>
                    {current && <span className="chip chip-acc">Current</span>}
                  </div>
                  <div>
                    <span className="price" style={{ fontSize: 36 }}>
                      {money(p.priceMonthly)}
                    </span>
                    <span className="muted"> / month</span>
                  </div>
                  <ul className="checks">
                    <li>Up to {p.seats} seats</li>
                    {p.features.map((f) => (
                      <li key={f}>{f}</li>
                    ))}
                  </ul>
                  {isOwner && !current && p.id !== 'free' && (
                    <button className="btn btn-primary btn-block" disabled={action.busy || !me.user.emailVerified} onClick={() => (viaPortal ? portal() : checkout(p.id))}>
                      {viaPortal ? `Switch to ${p.name}` : `Upgrade to ${p.name}`}
                    </button>
                  )}
                  {isOwner && !current && p.id === 'free' && data.hasBillingAccount && (
                    <button className="btn btn-block" disabled={action.busy} onClick={portal}>
                      Cancel subscription
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          {data.provider === 'fake' && (
            <p className="small muted">This server runs in offline demo mode, so checkout is simulated and no money moves. Set BILLING_PROVIDER=stripe for Stripe test mode.</p>
          )}
        </>
      )}
    </div>
  );
}

export default function BillingPage() {
  return (
    <Suspense>
      <Billing />
    </Suspense>
  );
}
