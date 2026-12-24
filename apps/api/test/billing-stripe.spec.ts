import request from 'supertest';
import Stripe from 'stripe';
import { StripeBillingProvider, toBillingEvent } from '../src/billing/stripe.provider';
import { startApp, TestApp } from './helpers';

/**
 * Stripe without the network: real signature checks with a test secret, and the one
 * read the app makes (subscriptions.retrieve) answered from memory. A real test-mode
 * checkout in a browser is not covered here; see the README's click-through list.
 */
const SECRET = 'whsec_test_kickstand';
const PRICES = { pro: 'price_pro_test', business: 'price_business_test' };

function fakeSubscription(over: { id?: string; customer?: string; status?: Stripe.Subscription.Status; price?: string; orgId?: string; periodEnd?: number }) {
  return {
    id: over.id ?? 'sub_123',
    object: 'subscription',
    customer: over.customer ?? 'cus_123',
    status: over.status ?? 'active',
    cancel_at_period_end: false,
    metadata: over.orgId ? { orgId: over.orgId } : {},
    items: { object: 'list', data: [{ price: { id: over.price ?? PRICES.pro }, current_period_end: over.periodEnd ?? 1_900_000_000 }] },
  } as unknown as Stripe.Subscription;
}

function signed(stripe: Stripe, payload: object, secret = SECRET) {
  const body = JSON.stringify(payload);
  return { body, header: stripe.webhooks.generateTestHeaderString({ payload: body, secret }) };
}

describe('Stripe provider (unit)', () => {
  const stripe = new Stripe('sk_test_dummy');
  const provider = new StripeBillingProvider(stripe, SECRET, PRICES);

  it('accepts a correctly signed event and rejects a wrong secret or no signature', () => {
    const payload = { id: 'evt_1', object: 'event', type: 'customer.subscription.updated', data: { object: fakeSubscription({ orgId: 'org-1' }) } };
    const ok = signed(stripe, payload);
    expect(provider.parseWebhook(Buffer.from(ok.body), ok.header)).toEqual({
      id: 'evt_1',
      type: 'customer.subscription.updated',
      subscriptionId: 'sub_123',
      customerId: 'cus_123',
      orgId: 'org-1',
    });
    const bad = signed(stripe, payload, 'whsec_someone_else');
    expect(() => provider.parseWebhook(Buffer.from(bad.body), bad.header)).toThrow();
    expect(() => provider.parseWebhook(Buffer.from(ok.body), undefined)).toThrow(/Stripe-Signature/);
    // A body changed after signing fails too.
    expect(() => provider.parseWebhook(Buffer.from(ok.body.replace('org-1', 'org-2')), ok.header)).toThrow();
  });

  it('maps checkout, invoice and unknown events', () => {
    const checkout = toBillingEvent({
      id: 'evt_2',
      type: 'checkout.session.completed',
      data: { object: { subscription: 'sub_9', customer: { id: 'cus_9' }, client_reference_id: 'org-9' } },
    } as unknown as Stripe.Event);
    expect(checkout).toEqual({ id: 'evt_2', type: 'checkout.session.completed', subscriptionId: 'sub_9', customerId: 'cus_9', orgId: 'org-9' });

    const invoice = toBillingEvent({
      id: 'evt_3',
      type: 'invoice.payment_failed',
      data: { object: { customer: 'cus_9', parent: { subscription_details: { subscription: 'sub_9' } } } },
    } as unknown as Stripe.Event);
    expect(invoice).toEqual({ id: 'evt_3', type: 'invoice.payment_failed', subscriptionId: 'sub_9', customerId: 'cus_9' });

    expect(toBillingEvent({ id: 'evt_4', type: 'charge.refunded', data: { object: {} } } as unknown as Stripe.Event)).toEqual({
      id: 'evt_4',
      type: 'charge.refunded',
    });
  });

  it('reads the plan from the price and the period end from the item', () => {
    expect(provider.toState(fakeSubscription({ price: PRICES.business, periodEnd: 1_800_000_000 }))).toMatchObject({
      plan: 'business',
      currentPeriodEnd: new Date(1_800_000_000 * 1000),
    });
    expect(provider.toState(fakeSubscription({ price: 'price_unknown' })).plan).toBe('free');
  });
});

describe('Stripe billing through the API', () => {
  const stripe = new Stripe('sk_test_dummy');
  const subs = new Map<string, Stripe.Subscription>();
  jest.spyOn(stripe.subscriptions, 'retrieve').mockImplementation((async (id: string) => {
    const sub = subs.get(id);
    if (!sub) throw new Error('No such subscription');
    return sub;
  }) as never);
  jest.spyOn(stripe.checkout.sessions, 'create').mockImplementation((async () => ({ url: 'https://checkout.stripe.com/c/pay/cs_test_1' })) as never);
  jest.spyOn(stripe.billingPortal.sessions, 'create').mockImplementation((async () => ({ url: 'https://billing.stripe.com/p/session/test_1' })) as never);

  let t: TestApp;
  beforeAll(async () => {
    t = await startApp(
      { BILLING_PROVIDER: 'stripe', STRIPE_SECRET_KEY: 'sk_test_dummy', STRIPE_WEBHOOK_SECRET: SECRET, STRIPE_PRICE_PRO: PRICES.pro, STRIPE_PRICE_BUSINESS: PRICES.business },
      { billing: new StripeBillingProvider(stripe, SECRET, PRICES) },
    );
  });
  afterAll(async () => {
    await t.close();
  });

  const post = (payload: object, header?: string) => {
    const req = request(t.app.getHttpServer()).post('/api/billing/webhook').set('Content-Type', 'application/json');
    if (header) req.set('Stripe-Signature', header);
    return req.send(JSON.stringify(payload));
  };

  it('upgrades on a signed webhook, once, and follows later changes', async () => {
    const owner = t.client();
    const { orgId } = await owner.signUp('Mae Jemison', 'mae@example.com');
    await owner.post('/auth/verify-email', { token: new URL(await t.lastLink('mae@example.com', '/verify-email')).searchParams.get('token') }).expect(200);
    const checkout = await owner.post(`/orgs/${orgId}/billing/checkout`, { plan: 'pro' }).expect(201);
    expect(checkout.body.url).toMatch(/^https:\/\/checkout\.stripe\.com\//);

    subs.set('sub_mae', fakeSubscription({ id: 'sub_mae', customer: 'cus_mae', orgId }));
    const completed = { id: 'evt_mae_1', object: 'event', type: 'checkout.session.completed', data: { object: { subscription: 'sub_mae', customer: 'cus_mae', client_reference_id: orgId } } };

    // Unsigned or wrongly signed: refused, nothing changes.
    await post(completed).expect(400);
    await post(completed, signed(stripe, completed, 'whsec_wrong').header).expect(400);
    expect((await owner.get(`/orgs/${orgId}/billing`).expect(200)).body.plan.id).toBe('free');

    const s = signed(stripe, completed);
    expect((await post(completed, s.header).expect(200)).body).toEqual({ received: true, result: 'processed' });
    expect((await post(completed, s.header).expect(200)).body).toEqual({ received: true, result: 'duplicate' });
    expect((await owner.get(`/orgs/${orgId}/billing`).expect(200)).body).toMatchObject({ plan: { id: 'pro' }, status: 'active', seats: { limit: 10 } });
    expect((await owner.post(`/orgs/${orgId}/billing/portal`).expect(200)).body.url).toMatch(/^https:\/\/billing\.stripe\.com\//);

    // A late, out-of-order "updated" event can't roll the plan back: the app reads the live state.
    subs.set('sub_mae', fakeSubscription({ id: 'sub_mae', customer: 'cus_mae', orgId, price: PRICES.business }));
    const stale = { id: 'evt_mae_0', object: 'event', type: 'customer.subscription.updated', data: { object: fakeSubscription({ id: 'sub_mae', customer: 'cus_mae', orgId, price: PRICES.pro }) } };
    await post(stale, signed(stripe, stale).header).expect(200);
    expect((await owner.get(`/orgs/${orgId}/billing`).expect(200)).body.plan.id).toBe('business');

    // A failed payment keeps the plan while Stripe retries; cancellation drops to Free.
    subs.set('sub_mae', fakeSubscription({ id: 'sub_mae', customer: 'cus_mae', orgId, price: PRICES.business, status: 'past_due' }));
    const failed = { id: 'evt_mae_2', object: 'event', type: 'invoice.payment_failed', data: { object: { customer: 'cus_mae', parent: { subscription_details: { subscription: 'sub_mae' } } } } };
    await post(failed, signed(stripe, failed).header).expect(200);
    expect((await owner.get(`/orgs/${orgId}/billing`).expect(200)).body).toMatchObject({ plan: { id: 'business' }, status: 'past_due' });

    subs.set('sub_mae', fakeSubscription({ id: 'sub_mae', customer: 'cus_mae', orgId, price: PRICES.business, status: 'canceled' }));
    const deleted = { id: 'evt_mae_3', object: 'event', type: 'customer.subscription.deleted', data: { object: subs.get('sub_mae') } };
    await post(deleted, signed(stripe, deleted).header).expect(200);
    expect((await owner.get(`/orgs/${orgId}/billing`).expect(200)).body).toMatchObject({ plan: { id: 'free' }, status: 'canceled' });

    // Events the app doesn't use are recorded and ignored.
    const other = { id: 'evt_other', object: 'event', type: 'charge.refunded', data: { object: {} } };
    expect((await post(other, signed(stripe, other).header).expect(200)).body.result).toBe('ignored');
  });
});
