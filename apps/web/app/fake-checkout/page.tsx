'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { AuthLayout } from '@/components/auth-layout';
import { ErrorNote, useAction } from '@/components/ui';
import { api } from '@/lib/api';
import { money } from '@/lib/format';
import { PRICING } from '@/lib/plans';

/**
 * Stands in for Stripe Checkout when the API runs with BILLING_PROVIDER=fake (offline demo).
 * No card is asked for and no money moves.
 */
function FakeCheckout() {
  const params = useSearchParams();
  const router = useRouter();
  const session = params.get('session') ?? '';
  const plan = PRICING.find((p) => p.id === params.get('plan'));
  const { busy, error, run } = useAction();

  async function pay() {
    if (await run(() => api('/billing/fake/complete', { body: { sessionId: session } }))) router.replace('/app/billing?checkout=success');
  }

  if (!session || !plan) return <p className="muted">This checkout link is incomplete. Start again from Billing.</p>;

  return (
    <div className="form">
      <span className="chip chip-warn" style={{ alignSelf: 'flex-start' }}>
        Demo checkout
      </span>
      <h1>Subscribe to {plan.name}</h1>
      <p className="muted">
        {money(plan.priceMonthly)} a month for up to {plan.seats} seats. This page stands in for Stripe while the server runs offline, so nothing is charged.
      </p>
      <ErrorNote error={error} />
      <button className="btn btn-primary btn-block" onClick={pay} disabled={busy}>
        {busy ? 'Confirming…' : 'Confirm demo subscription'}
      </button>
      <button className="btn btn-block" onClick={() => router.replace('/app/billing?checkout=cancelled')} disabled={busy}>
        Cancel
      </button>
    </div>
  );
}

export default function FakeCheckoutPage() {
  return (
    <AuthLayout>
      <Suspense>
        <FakeCheckout />
      </Suspense>
    </AuthLayout>
  );
}
