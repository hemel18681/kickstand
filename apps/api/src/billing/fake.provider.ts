import { randomUUID } from 'node:crypto';
import type { BillingEvent, BillingProvider, SubscriptionState } from './billing.provider';

/**
 * Stands in for Stripe in tests and offline demos. Checkout sends the browser to the
 * console's own /fake-checkout page; "paying" there produces the same events Stripe would.
 */
export class FakeBillingProvider implements BillingProvider {
  readonly name = 'fake' as const;
  private readonly sessions = new Map<string, { orgId: string; plan: 'pro' | 'business'; customerId: string }>();
  private readonly subscriptions = new Map<string, SubscriptionState>();

  constructor(private readonly appUrl: string) {}

  async createCheckout(input: Parameters<BillingProvider['createCheckout']>[0]) {
    const sessionId = `cs_fake_${randomUUID()}`;
    const customerId = input.customerId ?? `cus_fake_${randomUUID().slice(0, 8)}`;
    this.sessions.set(sessionId, { orgId: input.orgId, plan: input.plan, customerId });
    const url = new URL('/fake-checkout', this.appUrl);
    url.searchParams.set('session', sessionId);
    url.searchParams.set('plan', input.plan);
    return { url: url.toString() };
  }

  async createPortal(input: { customerId: string; returnUrl: string }) {
    const url = new URL('/fake-portal', this.appUrl);
    url.searchParams.set('customer', input.customerId);
    return { url: url.toString() };
  }

  /** The fake sends its events in-process, so the public webhook route accepts nothing from outside. */
  parseWebhook(): BillingEvent {
    throw new Error('The fake billing provider has no webhook');
  }

  /** The workspace a checkout session belongs to, without using it up. */
  checkoutOrg(sessionId: string): string | undefined {
    return this.sessions.get(sessionId)?.orgId;
  }

  /** The active subscription of a customer, if any. */
  hasActive(customerId: string): boolean {
    return [...this.subscriptions.values()].some((s) => s.customerId === customerId && s.status === 'active');
  }

  async getSubscription(subscriptionId: string): Promise<SubscriptionState> {
    const sub = this.subscriptions.get(subscriptionId);
    if (!sub) throw new Error(`Unknown subscription ${subscriptionId}`);
    return sub;
  }

  /** "Pays" a checkout session and returns the event Stripe would send. */
  completeCheckout(sessionId: string): BillingEvent {
    const session = this.sessions.get(sessionId);
    if (!session) throw new Error('Unknown or used checkout session');
    this.sessions.delete(sessionId);
    const id = `sub_fake_${randomUUID().slice(0, 8)}`;
    this.subscriptions.set(id, {
      id,
      customerId: session.customerId,
      status: 'active',
      plan: session.plan,
      currentPeriodEnd: new Date(Date.now() + 30 * 24 * 3600 * 1000),
      cancelAtPeriodEnd: false,
      orgId: session.orgId,
    });
    return { id: `evt_fake_${randomUUID()}`, type: 'checkout.session.completed', subscriptionId: id, customerId: session.customerId, orgId: session.orgId };
  }

  /** Cancels a subscription, as the Customer Portal would, and returns the event. */
  cancel(customerId: string): BillingEvent {
    const sub = [...this.subscriptions.values()].find((s) => s.customerId === customerId && s.status === 'active');
    if (!sub) throw new Error('No active subscription');
    sub.status = 'canceled';
    return { id: `evt_fake_${randomUUID()}`, type: 'customer.subscription.deleted', subscriptionId: sub.id, customerId, orgId: sub.orgId };
  }
}
