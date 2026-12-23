'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { NoWorkspace } from '@/components/app-shell';
import { useFeedback } from '@/components/feedback';
import { useSession } from '@/components/session';
import { EmptyState, ErrorNote, Loading, Meter, PageHead, useAction, useLoad } from '@/components/ui';
import { api } from '@/lib/api';
import { cents, formatDate, money, plural } from '@/lib/format';
import { PRICING } from '@/lib/plans';
import type { BillingSummary, Invoice, PlanId, PlanPreview } from '@/lib/types';

const STATUS: Record<string, { label: string; tone: string }> = {
  active: { label: 'Active', tone: 'chip-ok' },
  trialing: { label: 'Trial', tone: 'chip-acc' },
  past_due: { label: 'Payment failed', tone: 'chip-bad' },
  canceled: { label: 'Cancelled', tone: 'chip' },
};

const INVOICE_STATUS: Record<string, string> = { paid: 'Paid', open: 'Due', void: 'Void', uncollectible: 'Unpaid', draft: 'Draft' };

const planName = (id: PlanId) => PRICING.find((p) => p.id === id)?.name ?? id;

/** The lines the change-plan dialog shows: what is charged now, what comes next, and the seats. */
function PreviewLines({ p }: { p: PlanPreview }) {
  return (
    <ul className="preview-lines">
      {p.to === 'free' ? (
        <li>
          You keep {planName(p.from)} until <b>{p.endsAt ? formatDate(p.endsAt) : 'the end of this period'}</b>, then the workspace moves to Free. Nothing more is
          charged.
        </li>
      ) : p.dueNowCents > 0 ? (
        <li>
          <b>{cents(p.dueNowCents)}</b> is charged today for the rest of this period.
        </li>
      ) : p.dueNowCents < 0 ? (
        <li>
          <b>{cents(-p.dueNowCents)}</b> comes off your next invoice for the days you don&apos;t use.
        </li>
      ) : null}
      {p.to !== 'free' && (
        <li>
          Then <b>{cents(p.nextAmountCents)}</b> a month{p.nextDate ? `, next on ${formatDate(p.nextDate)}` : ''}.
        </li>
      )}
      <li>
        Seats: {p.seats.used} in use, {p.seats.limit} on {planName(p.to)}.
      </li>
    </ul>
  );
}

function Billing() {
  const { workspace, me, refresh } = useSession();
  const { confirm, toast } = useFeedback();
  const router = useRouter();
  const params = useSearchParams();
  const orgId = workspace?.id;
  const isOwner = workspace?.role === 'owner';
  const canSeeInvoices = workspace?.role === 'owner' || workspace?.role === 'admin';
  const summary = useLoad(() => (orgId ? api<BillingSummary>(`/orgs/${orgId}/billing`) : Promise.resolve(undefined)), [orgId]);
  const invoices = useLoad(() => (orgId && canSeeInvoices ? api<Invoice[]>(`/orgs/${orgId}/billing/invoices`) : Promise.resolve([])), [orgId, canSeeInvoices]);
  const action = useAction();
  const returned = params.get('checkout');
  const wanted = params.get('plan') as PlanId | null;
  const [waiting, setWaiting] = useState(returned === 'success');

  // The payment page sends people back before its webhook may have arrived, so check a few times for the new plan.
  useEffect(() => {
    if (returned !== 'success' || !orgId) return;
    let tries = 0;
    const timer = setInterval(async () => {
      tries += 1;
      const next = await api<BillingSummary>(`/orgs/${orgId}/billing`).catch(() => undefined);
      if ((next && next.plan.id !== 'free') || tries >= 10) {
        clearInterval(timer);
        setWaiting(false);
        await Promise.all([summary.reload(), invoices.reload(), refresh()]);
        router.replace('/app/billing');
      }
    }, 1500);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [returned, orgId]);

  if (!workspace || !orgId) return <NoWorkspace />;
  const ws = workspace;
  const data = summary.data;

  async function reloadAll() {
    await Promise.all([summary.reload(), invoices.reload(), refresh()]);
  }

  async function goTo(path: string, body?: unknown) {
    let url = '';
    const ok = await action.run(async () => {
      url = (await api<{ url: string }>(path, { method: 'POST', body })).url;
    });
    if (ok && url) window.location.assign(url);
  }

  const portal = () => goTo(`/orgs/${orgId}/billing/portal`);

  /** One flow for every plan button: look at what the change costs, ask, then do it. */
  async function choose(to: PlanId) {
    let preview: PlanPreview | undefined;
    const ok = await action.run(async () => {
      preview = await api<PlanPreview>(`/orgs/${orgId}/billing/preview?plan=${to}`);
    });
    if (!ok || !preview) return;
    const p = preview;
    if (!p.fits) {
      // Said in a dialog, right where they clicked, instead of a notice at the top of a long page.
      const extra = p.seats.used - p.seats.limit;
      const toTeam = await confirm({
        title: `Your team doesn't fit ${planName(to)} yet`,
        body: `${planName(to)} has ${plural(p.seats.limit, 'seat')} and ${p.seats.used} are in use, pending invitations included. Remove ${plural(extra, 'person or invitation', 'people or invitations')} on the Team page first.`,
        confirmLabel: 'Go to Team',
        cancelLabel: 'Close',
      });
      if (toTeam) router.push('/app/team');
      return;
    }
    if (p.needsCheckout) {
      await goTo(`/orgs/${orgId}/billing/checkout`, { plan: to });
      return;
    }
    const downgrade = to === 'free';
    const yes = await confirm({
      title: downgrade ? `Move ${ws.name} to Free?` : `Switch to ${planName(to)}?`,
      body: <PreviewLines p={p} />,
      confirmLabel: downgrade ? 'Downgrade to Free' : `Switch to ${planName(to)}`,
      cancelLabel: downgrade ? `Keep ${planName(p.from)}` : 'Not now',
      danger: downgrade,
    });
    if (!yes) return;
    const done = await action.run(() =>
      downgrade ? api(`/orgs/${orgId}/billing/cancel`, { method: 'POST' }) : api(`/orgs/${orgId}/billing/change-plan`, { body: { plan: to } }),
    );
    if (!done) return;
    await reloadAll();
    toast(downgrade ? `${planName(p.from)} stays until ${p.endsAt ? formatDate(p.endsAt) : 'the end of this period'}.` : `You're on ${planName(to)} now.`, {
      undo: downgrade ? () => resume() : undefined,
      undoLabel: `Keep ${planName(p.from)}`,
    });
  }

  async function resume() {
    if (await action.run(() => api(`/orgs/${orgId}/billing/resume`, { method: 'POST' }))) {
      await reloadAll();
      toast('Your plan carries on as before.');
    }
  }

  const status = data?.status ? STATUS[data.status] : undefined;
  const ending = !!data?.cancelAtPeriodEnd && !!data.currentPeriodEnd;
  const picked = wanted && data && wanted !== data.plan.id && PRICING.some((p) => p.id === wanted) ? wanted : null;
  const verifyFirst = !me.user.emailVerified;

  return (
    <div className="stack" style={{ gap: 24 }}>
      <PageHead eyebrow={ws.name} title="Billing">
        {isOwner ? 'Your plan, seats, card and invoices.' : 'Only owners can change the plan.'}
      </PageHead>
      {waiting && (
        <div className="notice notice-info" role="status">
          Payment received. Updating your plan…
        </div>
      )}
      {returned === 'cancelled' && (
        <div className="notice notice-info" role="status">
          Checkout was cancelled. Nothing was charged.
        </div>
      )}
      {picked && isOwner && !waiting && (
        <div className="notice notice-info" role="status">
          You picked {planName(picked)} on the pricing page. It&apos;s marked below.
        </div>
      )}
      <ErrorNote error={action.error ?? summary.error} />
      {!data ? (
        <Loading />
      ) : (
        <>
          {data.status === 'past_due' && (
            <div className="notice notice-bad" role="alert">
              <b>Your last payment didn&apos;t go through.</b> We&apos;ll try again over the next few days. Update your card to keep {data.plan.name}.
              {isOwner && (
                <button className="btn btn-sm" style={{ marginLeft: 12 }} onClick={portal} disabled={action.busy}>
                  Update card
                </button>
              )}
            </div>
          )}
          {ending && (
            <div className="notice notice-warn" role="status">
              {data.plan.name} ends on <b>{formatDate(data.currentPeriodEnd!)}</b>. After that the workspace moves to Free with {plural(PRICING[0].seats, 'seat')}.
              {isOwner && (
                <button className="btn btn-sm" style={{ marginLeft: 12 }} onClick={resume} disabled={action.busy}>
                  Keep {data.plan.name}
                </button>
              )}
            </div>
          )}
          <div className="split">
            <div className="main stack" style={{ gap: 16 }}>
              <section className="card stack" style={{ gap: 16 }}>
                <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <span className="small muted">Current plan</span>
                    <h2 style={{ fontSize: 28 }}>
                      {data.plan.name}{' '}
                      {ending ? (
                        <span className="chip chip-warn" style={{ verticalAlign: 'middle' }}>
                          Ends {formatDate(data.currentPeriodEnd!)}
                        </span>
                      ) : (
                        status && (
                          <span className={`chip ${status.tone}`} style={{ verticalAlign: 'middle' }}>
                            {status.label}
                          </span>
                        )
                      )}
                    </h2>
                    <p className="muted">
                      {data.plan.priceMonthly > 0 ? `${money(data.plan.priceMonthly)} a month` : 'No charge'}
                      {data.currentPeriodEnd && !ending && data.plan.id !== 'free' && `, renews ${formatDate(data.currentPeriodEnd)}`}
                    </p>
                  </div>
                </div>
                <div className="stack" style={{ gap: 8 }}>
                  <span className="small muted">
                    Seats: {data.seats.used} of {data.seats.limit} used, pending invitations included
                  </span>
                  <Meter used={data.seats.used} limit={data.seats.limit} label="Seats used" />
                </div>
              </section>
            </div>

            <aside className="side">
              {canSeeInvoices && (
                <section className="card stack" style={{ gap: 12 }}>
                  <h2>Payment method</h2>
                  {data.paymentMethod ? (
                    <p>
                      <b style={{ textTransform: 'capitalize' }}>{data.paymentMethod.brand}</b> ending {data.paymentMethod.last4}
                      <span className="small muted" style={{ display: 'block' }}>
                        Expires {String(data.paymentMethod.expMonth).padStart(2, '0')}/{data.paymentMethod.expYear}
                      </span>
                    </p>
                  ) : (
                    <p className="small muted">No card on file. You add one when you choose a paid plan.</p>
                  )}
                  {isOwner && data.hasSubscription && (
                    <button className="btn btn-sm" onClick={portal} disabled={action.busy}>
                      {data.provider === 'fake' ? 'Manage subscription (demo)' : 'Change card or cancel in Stripe'}
                    </button>
                  )}
                </section>
              )}
              {!isOwner && (
                <section className="card stack" style={{ gap: 8 }}>
                  <h2>Need a bigger plan?</h2>
                  <p className="small muted">Ask an owner of {ws.name}. They can change the plan here.</p>
                  <Link className="small" href="/app/team">
                    See who the owners are
                  </Link>
                </section>
              )}
            </aside>
          </div>

          <div className="tiers">
            {PRICING.map((p) => {
              const current = p.id === data.plan.id;
              const cls = ['tier', current ? 'featured' : '', picked === p.id ? 'picked' : ''].join(' ').trim();
              const up = p.priceMonthly > data.plan.priceMonthly;
              return (
                <div key={p.id} className={cls}>
                  <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                    <h3>{p.name}</h3>
                    {current && <span className="chip chip-acc">Your plan</span>}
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
                    <>
                      <button
                        className={up ? 'btn btn-primary btn-block' : 'btn btn-block'}
                        disabled={action.busy || (verifyFirst && !data.hasSubscription)}
                        onClick={() => choose(p.id)}
                      >
                        {data.hasSubscription ? `Switch to ${p.name}` : `Upgrade to ${p.name}`}
                      </button>
                      {verifyFirst && !data.hasSubscription && <p className="why-disabled">Confirm your email address before you pay.</p>}
                    </>
                  )}
                  {isOwner && !current && p.id === 'free' && data.hasSubscription && !ending && (
                    <button className="btn btn-block" disabled={action.busy} onClick={() => choose('free')}>
                      Downgrade to Free
                    </button>
                  )}
                  {isOwner && !current && p.id === 'free' && ending && <p className="small muted">Moves here on {formatDate(data.currentPeriodEnd!)}.</p>}
                </div>
              );
            })}
          </div>
          {data.provider === 'fake' && (
            <p className="small muted">This server runs in offline demo mode, so checkout is simulated and no money moves. Set BILLING_PROVIDER=stripe for Stripe test mode.</p>
          )}

          {canSeeInvoices && (
            <section className="card card-flush">
              <div className="card-head">
                <h2>Invoices</h2>
              </div>
              {!invoices.data ? (
                <div style={{ padding: 20 }}>
                  <Loading />
                </div>
              ) : invoices.data.length === 0 ? (
                <EmptyState title="No invoices yet">Each payment adds an invoice here with a link to a copy for your records.</EmptyState>
              ) : (
                <div className="table-wrap">
                  <table className="table table-stack">
                    <thead>
                      <tr>
                        <th scope="col">Date</th>
                        <th scope="col">What for</th>
                        <th scope="col">Amount</th>
                        <th scope="col">Status</th>
                        <th scope="col">
                          <span className="sr-only">Copy</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {invoices.data.map((inv) => (
                        <tr key={inv.id}>
                          <td className="cell-lead">{formatDate(inv.createdAt)}</td>
                          <td data-label="What for">
                            {inv.description}
                            {inv.number && <span className="small muted" style={{ display: 'block' }}>{inv.number}</span>}
                          </td>
                          <td data-label="Amount">{cents(inv.amount)}</td>
                          <td data-label="Status">
                            <span className={inv.status === 'paid' ? 'chip chip-ok' : 'chip'}>{INVOICE_STATUS[inv.status] ?? inv.status}</span>
                          </td>
                          <td className="cell-actions">
                            {inv.url && (
                              <a className="btn btn-sm" href={inv.url} target="_blank" rel="noreferrer">
                                View
                              </a>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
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
