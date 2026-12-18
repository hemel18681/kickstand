import Stripe from 'stripe';
import type { BillingEvent, BillingProvider, SubscriptionState } from './billing.provider';
import type { PlanId } from './plans';

type Prices = { pro?: string; business?: string };

export class StripeBillingProvider implements BillingProvider {
  readonly name = 'stripe' as const;

  constructor(
    private readonly stripe: Stripe,
    private readonly webhookSecret: string,
    private readonly prices: Prices,
  ) {}

  async createCheckout(input: Parameters<BillingProvider['createCheckout']>[0]) {
    const price = this.prices[input.plan];
    if (!price) throw new Error(`No Stripe price configured for ${input.plan}`);
    const session = await this.stripe.checkout.sessions.create({
      mode: 'subscription',
      line_items: [{ price, quantity: 1 }],
      client_reference_id: input.orgId,
      ...(input.customerId ? { customer: input.customerId } : { customer_email: input.email }),
      subscription_data: { metadata: { orgId: input.orgId } },
      allow_promotion_codes: true,
      success_url: input.successUrl,
      cancel_url: input.cancelUrl,
    });
    if (!session.url) throw new Error('Stripe returned no Checkout URL');
    return { url: session.url };
  }

  async createPortal(input: { customerId: string; returnUrl: string }) {
    const session = await this.stripe.billingPortal.sessions.create({ customer: input.customerId, return_url: input.returnUrl });
    return { url: session.url };
  }

  parseWebhook(rawBody: Buffer, signature: string | undefined): BillingEvent {
    if (!signature) throw new Error('Missing Stripe-Signature header');
    const event = this.stripe.webhooks.constructEvent(rawBody, signature, this.webhookSecret);
    return toBillingEvent(event);
  }

  async getSubscription(subscriptionId: string): Promise<SubscriptionState> {
    const sub = await this.stripe.subscriptions.retrieve(subscriptionId);
    return this.toState(sub);
  }

  toState(sub: Stripe.Subscription): SubscriptionState {
    const item = sub.items.data[0];
    const priceId = item?.price?.id;
    const plan: PlanId = priceId === this.prices.business ? 'business' : priceId === this.prices.pro ? 'pro' : 'free';
    return {
      id: sub.id,
      customerId: idOf(sub.customer)!,
      status: sub.status,
      plan,
      currentPeriodEnd: item?.current_period_end ? new Date(item.current_period_end * 1000) : null,
      cancelAtPeriodEnd: sub.cancel_at_period_end,
      orgId: sub.metadata?.orgId || undefined,
    };
  }
}

function idOf(value: string | { id: string } | null | undefined): string | undefined {
  if (!value) return undefined;
  return typeof value === 'string' ? value : value.id;
}

/** Narrows a Stripe event to the few fields the app acts on. */
export function toBillingEvent(event: Stripe.Event): BillingEvent {
  const base = { id: event.id, type: event.type };
  switch (event.type) {
    case 'checkout.session.completed': {
      const s = event.data.object;
      return {
        ...base,
        subscriptionId: idOf(s.subscription),
        customerId: idOf(s.customer),
        orgId: s.client_reference_id ?? undefined,
      };
    }
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted': {
      const sub = event.data.object;
      return { ...base, subscriptionId: sub.id, customerId: idOf(sub.customer), orgId: sub.metadata?.orgId || undefined };
    }
    case 'invoice.paid':
    case 'invoice.payment_failed': {
      const inv = event.data.object;
      const subRef = inv.parent?.subscription_details?.subscription;
      return { ...base, subscriptionId: idOf(subRef), customerId: idOf(inv.customer) };
    }
    default:
      return base;
  }
}
