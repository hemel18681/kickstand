import type { PlanId } from './plans';

/** What the app needs from a payment provider. Stripe in production, a fake in tests and offline demos. */
export interface BillingProvider {
  readonly name: 'stripe' | 'fake';
  createCheckout(input: {
    orgId: string;
    plan: Exclude<PlanId, 'free'>;
    customerId: string | null;
    email: string;
    successUrl: string;
    cancelUrl: string;
  }): Promise<{ url: string }>;
  createPortal(input: { customerId: string; returnUrl: string }): Promise<{ url: string }>;
  /** Checks the signature and turns the raw webhook body into an event. Throws if it isn't genuine. */
  parseWebhook(rawBody: Buffer, signature: string | undefined): BillingEvent;
  /** Reads a subscription's current state, so webhooks that arrive out of order can't roll a plan back. */
  getSubscription(subscriptionId: string): Promise<SubscriptionState>;
}

export interface BillingEvent {
  id: string;
  type: string;
  /** Set for events that concern a subscription. */
  subscriptionId?: string;
  customerId?: string;
  /** Workspace id, from Checkout's client_reference_id or the subscription metadata. */
  orgId?: string;
}

export interface SubscriptionState {
  id: string;
  customerId: string;
  status: string;
  plan: PlanId;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  orgId?: string;
}

export const BILLING_PROVIDER = Symbol('BILLING_PROVIDER');

/** Event types that change a workspace's plan. Others are recorded and ignored. */
export const HANDLED_EVENTS = new Set([
  'checkout.session.completed',
  'customer.subscription.created',
  'customer.subscription.updated',
  'customer.subscription.deleted',
  'invoice.paid',
  'invoice.payment_failed',
]);
