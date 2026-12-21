import { randomUUID } from 'node:crypto';
import type { Db } from '../db/db';
import type { BillingEvent, BillingProvider, Invoice, PaymentMethod, SubscriptionState } from './billing.provider';
import { PLANS, type PlanId } from './plans';

const DAY = 24 * 3600 * 1000;
const PERIOD_DAYS = 30;

interface SubRow {
  id: string;
  customer_id: string;
  org_id: string | null;
  plan: PlanId;
  status: string;
  current_period_end: Date | null;
  cancel_at_period_end: boolean;
}

/**
 * Stands in for Stripe in tests and offline demos. Checkout sends the browser to the
 * console's own /fake-checkout page; "paying" there produces the same events Stripe would.
 * Its state lives in the database, so subscriptions survive a restart and the seed can add one.
 */
export class FakeBillingProvider implements BillingProvider {
  readonly name = 'fake' as const;

  constructor(
    private readonly appUrl: string,
    private readonly db: Db,
  ) {}

  async createCheckout(input: Parameters<BillingProvider['createCheckout']>[0]) {
    const sessionId = `cs_fake_${randomUUID()}`;
    const customerId = input.customerId ?? `cus_fake_${randomUUID().slice(0, 8)}`;
    await this.db.query('insert into fake_checkout_sessions (id, org_id, plan, customer_id) values ($1, $2, $3, $4)', [
      sessionId,
      input.orgId,
      input.plan,
      customerId,
    ]);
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

  /** The workspace an unused checkout session belongs to, without using it up. */
  async checkoutOrg(sessionId: string): Promise<string | undefined> {
    const [row] = await this.db.query<{ org_id: string }>('select org_id from fake_checkout_sessions where id = $1 and used_at is null', [sessionId]);
    return row?.org_id;
  }

  /** The customer's subscription that is still running, if any. */
  async activeFor(customerId: string): Promise<SubscriptionState | null> {
    const [row] = await this.db.query<SubRow>(
      `select * from fake_subscriptions where customer_id = $1 and status = 'active' order by created_at desc limit 1`,
      [customerId],
    );
    return row ? toState(row) : null;
  }

  async getSubscription(subscriptionId: string): Promise<SubscriptionState> {
    const [row] = await this.db.query<SubRow>('select * from fake_subscriptions where id = $1', [subscriptionId]);
    if (!row) throw new Error(`Unknown subscription ${subscriptionId}`);
    return toState(row);
  }

  /** "Pays" a checkout session and returns the event Stripe would send. */
  async completeCheckout(sessionId: string): Promise<BillingEvent> {
    const [session] = await this.db.query<{ org_id: string; plan: 'pro' | 'business'; customer_id: string }>(
      'update fake_checkout_sessions set used_at = now() where id = $1 and used_at is null returning org_id, plan, customer_id',
      [sessionId],
    );
    if (!session) throw new Error('Unknown or used checkout session');
    const id = `sub_fake_${randomUUID().slice(0, 8)}`;
    const end = new Date(Date.now() + PERIOD_DAYS * DAY);
    await this.db.query(
      `insert into fake_subscriptions (id, customer_id, org_id, plan, status, current_period_end) values ($1, $2, $3, $4, 'active', $5)`,
      [id, session.customer_id, session.org_id, session.plan, end],
    );
    await this.addInvoice(session.customer_id, `${PLANS[session.plan].name} plan, ${PERIOD_DAYS} days`, PLANS[session.plan].priceMonthly * 100);
    return { id: `evt_fake_${randomUUID()}`, type: 'checkout.session.completed', subscriptionId: id, customerId: session.customer_id, orgId: session.org_id };
  }

  async changePlan(subscriptionId: string, plan: Exclude<PlanId, 'free'>): Promise<SubscriptionState> {
    const sub = await this.getSubscription(subscriptionId);
    if (sub.plan === plan) return sub;
    const due = prorate(sub.plan, plan, sub.currentPeriodEnd);
    await this.db.query('update fake_subscriptions set plan = $2, cancel_at_period_end = false where id = $1', [subscriptionId, plan]);
    if (due !== 0) {
      const what = due > 0 ? `Change to ${PLANS[plan].name}, rest of this period` : `Credit for moving to ${PLANS[plan].name}`;
      await this.addInvoice(sub.customerId, what, due);
    }
    return this.getSubscription(subscriptionId);
  }

  async setCancelAtPeriodEnd(subscriptionId: string, cancel: boolean): Promise<SubscriptionState> {
    await this.db.query('update fake_subscriptions set cancel_at_period_end = $2 where id = $1', [subscriptionId, cancel]);
    return this.getSubscription(subscriptionId);
  }

  /** Demo only: ends a subscription today, as if the paid period had run out. Returns the event. */
  async endNow(customerId: string): Promise<BillingEvent> {
    const sub = await this.activeFor(customerId);
    if (!sub) throw new Error('No active subscription');
    await this.db.query(`update fake_subscriptions set status = 'canceled', cancel_at_period_end = false where id = $1`, [sub.id]);
    return { id: `evt_fake_${randomUUID()}`, type: 'customer.subscription.deleted', subscriptionId: sub.id, customerId, orgId: sub.orgId };
  }

  /**
   * Time passes in the demo too: a period that has ended either renews (with an invoice)
   * or, when the plan was set to end, finishes. Returns the event to apply, if anything changed.
   */
  async catchUp(customerId: string, now = Date.now()): Promise<BillingEvent | null> {
    const sub = await this.activeFor(customerId);
    if (!sub?.currentPeriodEnd || sub.currentPeriodEnd.getTime() > now) return null;
    if (sub.cancelAtPeriodEnd) return this.endNow(customerId);
    let end = sub.currentPeriodEnd.getTime();
    while (end <= now) {
      end += PERIOD_DAYS * DAY;
      await this.addInvoice(customerId, `${PLANS[sub.plan].name} plan, ${PERIOD_DAYS} days`, PLANS[sub.plan].priceMonthly * 100);
    }
    await this.db.query('update fake_subscriptions set current_period_end = $2 where id = $1', [sub.id, new Date(end)]);
    return { id: `evt_fake_${randomUUID()}`, type: 'customer.subscription.updated', subscriptionId: sub.id, customerId, orgId: sub.orgId };
  }

  async listInvoices(customerId: string): Promise<Invoice[]> {
    const rows = await this.db.query<{ id: string; number: string; description: string; amount_cents: number; status: string; created_at: Date }>(
      'select id, number, description, amount_cents, status, created_at from fake_invoices where customer_id = $1 order by created_at desc limit 24',
      [customerId],
    );
    return rows.map((r) => ({
      id: r.id,
      number: r.number,
      description: r.description,
      amount: Number(r.amount_cents),
      currency: 'usd',
      status: r.status,
      createdAt: r.created_at,
      url: null,
    }));
  }

  /** The demo "card" every fake checkout pretends to use. */
  async paymentMethod(customerId: string): Promise<PaymentMethod | null> {
    const [row] = await this.db.query('select 1 from fake_subscriptions where customer_id = $1 limit 1', [customerId]);
    return row ? { brand: 'Demo card', last4: '4242', expMonth: 12, expYear: new Date().getFullYear() + 3 } : null;
  }

  private async addInvoice(customerId: string, description: string, amountCents: number) {
    const [{ n }] = await this.db.query<{ n: number }>('select count(*) as n from fake_invoices where customer_id = $1', [customerId]);
    const number = `DEMO-${customerId.slice(-4).toUpperCase()}-${String(Number(n) + 1).padStart(4, '0')}`;
    await this.db.query(
      `insert into fake_invoices (id, customer_id, number, description, amount_cents, status) values ($1, $2, $3, $4, $5, $6)`,
      [`in_fake_${randomUUID().slice(0, 12)}`, customerId, number, description, amountCents, amountCents < 0 ? 'credit' : 'paid'],
    );
  }
}

function toState(row: SubRow): SubscriptionState {
  return {
    id: row.id,
    customerId: row.customer_id,
    status: row.status,
    plan: row.plan,
    currentPeriodEnd: row.current_period_end ? new Date(row.current_period_end) : null,
    cancelAtPeriodEnd: row.cancel_at_period_end,
    orgId: row.org_id ?? undefined,
  };
}

/**
 * What moving from one plan to another costs for the rest of the paid period, in cents.
 * Positive is charged now; negative is a credit on the next invoice. Same rule Stripe uses by default.
 */
export function prorate(from: PlanId, to: PlanId, periodEnd: Date | null, now = Date.now()): number {
  if (!periodEnd) return 0;
  const left = Math.min(1, Math.max(0, (periodEnd.getTime() - now) / (PERIOD_DAYS * DAY)));
  return Math.round((PLANS[to].priceMonthly - PLANS[from].priceMonthly) * 100 * left);
}
