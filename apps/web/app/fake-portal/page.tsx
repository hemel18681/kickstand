'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { AuthLayout } from '@/components/auth-layout';
import { useFeedback } from '@/components/feedback';
import { SessionProvider } from '@/components/session';
import { ErrorNote, Loading, useAction, useLoad } from '@/components/ui';
import { api } from '@/lib/api';
import { cents, formatDate } from '@/lib/format';
import type { BillingSummary, Invoice } from '@/lib/types';

interface PortalData {
  orgId: string;
  orgName: string;
  summary: BillingSummary;
  invoices: Invoice[];
}

/**
 * Stands in for the Stripe customer portal in offline demo mode (BILLING_PROVIDER=fake).
 * Plan changes, cancelling and resuming live on the app's own Billing page; this page shows
 * what Stripe's portal would (card, invoices) and can end the subscription at once, as if the
 * paid period had run out, so the end-of-plan flow can be tried without waiting a month.
 */
function FakePortal() {
  const customer = useSearchParams().get('customer') ?? '';
  const router = useRouter();
  const { confirm, toast } = useFeedback();
  const { data, error } = useLoad(() => api<PortalData>(`/billing/fake/customer?customer=${encodeURIComponent(customer)}`), [customer]);
  const end = useAction();

  async function endNow() {
    if (!data) return;
    const ok = await confirm({
      title: `End ${data.summary.plan.name} now?`,
      body: (
        <p>
          {data.orgName} moves to Free straight away, as if the paid period had run out. In the real portal this happens on the renewal date instead. Nothing is charged
          or refunded in the demo.
        </p>
      ),
      confirmLabel: 'End it now',
      danger: true,
    });
    if (!ok) return;
    if (await end.run(() => api('/billing/fake/cancel', { body: { orgId: data.orgId } }))) {
      toast(`${data.orgName} is on Free now.`);
      router.replace('/app/billing');
    }
  }

  if (error) {
    return (
      <div className="form">
        <h1>This billing link doesn&apos;t work</h1>
        <ErrorNote error={error} />
        <Link href="/app/billing" className="btn btn-block">
          Back to billing
        </Link>
      </div>
    );
  }
  if (!data) return <Loading />;
  const s = data.summary;

  return (
    <div className="form">
      <span className="chip chip-warn" style={{ alignSelf: 'flex-start' }}>
        Demo billing portal
      </span>
      <h1>{data.orgName}</h1>
      <p className="muted">With Stripe connected, this is Stripe&apos;s own portal where owners update cards and download invoices.</p>
      <dl className="facts">
        <dt>Plan</dt>
        <dd>
          {s.plan.name}
          {s.cancelAtPeriodEnd && s.currentPeriodEnd ? `, ends ${formatDate(s.currentPeriodEnd)}` : s.currentPeriodEnd ? `, renews ${formatDate(s.currentPeriodEnd)}` : ''}
        </dd>
        <dt>Card</dt>
        <dd>{s.paymentMethod ? `${s.paymentMethod.brand} ending ${s.paymentMethod.last4}` : 'None on file'}</dd>
        <dt>Invoices</dt>
        <dd>{data.invoices.length ? data.invoices.map((i) => `${formatDate(i.createdAt)} ${cents(i.amount)}`).join(', ') : 'None yet'}</dd>
      </dl>
      <ErrorNote error={end.error} />
      {s.hasSubscription && (
        <button className="btn btn-danger btn-block" onClick={endNow} disabled={end.busy}>
          {end.busy ? 'Ending…' : 'End the subscription now'}
        </button>
      )}
      <Link href="/app/billing" className="btn btn-primary btn-block">
        Back to billing
      </Link>
    </div>
  );
}

export default function FakePortalPage() {
  return (
    <SessionProvider>
      <AuthLayout>
        <Suspense>
          <FakePortal />
        </Suspense>
      </AuthLayout>
    </SessionProvider>
  );
}
