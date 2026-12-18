'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AuthLayout } from '@/components/auth-layout';
import { SessionProvider, useSession } from '@/components/session';
import { ErrorNote, useAction } from '@/components/ui';
import { api } from '@/lib/api';

/** Stands in for the Stripe customer portal in offline demo mode (BILLING_PROVIDER=fake). */
function FakePortal() {
  const { workspace } = useSession();
  const router = useRouter();
  const { busy, error, run } = useAction();

  async function cancel() {
    if (!workspace) return;
    if (await run(() => api('/billing/fake/cancel', { body: { orgId: workspace.id } }))) router.replace('/app/billing');
  }

  return (
    <div className="form">
      <span className="chip chip-warn" style={{ alignSelf: 'flex-start' }}>
        Demo billing portal
      </span>
      <h1>Manage {workspace?.name ?? 'your'} subscription</h1>
      <p className="muted">With Stripe connected, this is Stripe&apos;s own portal where owners change cards, switch plans and download invoices.</p>
      <ErrorNote error={error} />
      <button className="btn btn-danger btn-block" onClick={cancel} disabled={busy || !workspace}>
        {busy ? 'Cancelling…' : 'Cancel subscription now'}
      </button>
      <Link href="/app/billing" className="btn btn-block">
        Back to billing
      </Link>
    </div>
  );
}

export default function FakePortalPage() {
  return (
    <SessionProvider>
      <AuthLayout>
        <FakePortal />
      </AuthLayout>
    </SessionProvider>
  );
}
