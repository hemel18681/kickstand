import Stripe from 'stripe';
import type { BillingEvent, BillingProvider, Invoice, PaymentMethod, SubscriptionState } from './billing.provider';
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

  async changePlan(subscriptionId: string, plan: Exclude<PlanId, 'free'>): Promise<SubscriptionState> {
    const price = this.prices[plan];
    if (!price) throw new Error(`No Stripe price configured for ${plan}`);
    const sub = await this.stripe.subscriptions.retrieve(subscriptionId);
    const item = sub.items.data[0];
    const updated = await this.stripe.subscriptions.update(subscriptionId, {
      items: [{ id: item.id, price }],
      proration_behavior: 'always_invoice',
      cancel_at_period_end: false,
    });
    return this.toState(updated);
  }

  async setCancelAtPeriodEnd(subscriptionId: string, cancel: boolean): Promise<SubscriptionState> {
    const updated = await this.stripe.subscriptions.update(subscriptionId, { cancel_at_period_end: cancel });
    return this.toState(updated);
  }

  async listInvoices(customerId: string): Promise<Invoice[]> {
    const list = await this.stripe.invoices.list({ customer: customerId, limit: 24 });
    return list.data.map((inv: Stripe.Invoice) => ({
      id: inv.id ?? '',
      number: inv.number ?? null,
      description: inv.lines?.data?.[0]?.description ?? 'Subscription',
      amount: inv.total,
      currency: inv.currency,
      status: inv.status ?? 'draft',
      createdAt: new Date(inv.created * 1000),
      url: inv.hosted_invoice_url ?? null,
    }));
  }

  async paymentMethod(customerId: string): Promise<PaymentMethod | null> {
    const list = await this.stripe.paymentMethods.list({ customer: customerId, type: 'card', limit: 1 });
    const card = list.data[0]?.card;
    return card ? { brand: card.brand, last4: card.last4, expMonth: card.exp_month, expYear: card.exp_year } : null;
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
