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
  /** Moves a subscription to another paid plan, charging or crediting the difference. */
  changePlan(subscriptionId: string, plan: Exclude<PlanId, 'free'>): Promise<SubscriptionState>;
  /** true: the plan ends when the paid period does. false: it renews again (Resume). */
  setCancelAtPeriodEnd(subscriptionId: string, cancel: boolean): Promise<SubscriptionState>;
  listInvoices(customerId: string): Promise<Invoice[]>;
  paymentMethod(customerId: string): Promise<PaymentMethod | null>;
}

export interface Invoice {
  id: string;
  number: string | null;
  description: string;
  /** In cents. */
  amount: number;
  currency: string;
  status: string;
  createdAt: Date;
  /** A page where the invoice can be viewed or downloaded, when the provider has one. */
  url: string | null;
}

export interface PaymentMethod {
  brand: string;
  last4: string;
  expMonth: number;
  expYear: number;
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
