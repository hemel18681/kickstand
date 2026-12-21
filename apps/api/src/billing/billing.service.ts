import { BadRequestException, ConflictException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { AppConfig, CONFIG } from '../config';
import type { OrgContext, SessionUser } from '../common/request';
import { DB, Db } from '../db/db';
import { BILLING_PROVIDER, BillingEvent, BillingProvider, HANDLED_EVENTS, SubscriptionState } from './billing.provider';
import { FakeBillingProvider, prorate } from './fake.provider';
import { PlanId, planForStatus, PLANS, seatLimit } from './plans';

export type WebhookResult = 'processed' | 'duplicate' | 'ignored';
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

interface OrgBillingRow {
  plan: PlanId;
  subscription_status: string | null;
  current_period_end: Date | null;
  cancel_at_period_end: boolean;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
}

@Injectable()
export class BillingService {
  private readonly logger = new Logger('Billing');

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CONFIG) private readonly config: AppConfig,
    @Inject(BILLING_PROVIDER) readonly provider: BillingProvider,
    private readonly audit: AuditService,
  ) {}

  /** Members plus pending, unexpired invitations: what the seat limit counts. */
  async seatsUsed(orgId: string): Promise<number> {
    const [row] = await this.db.query<{ n: number }>(
      `select (select count(*) from memberships where org_id = $1)
            + (select count(*) from invitations where org_id = $1 and accepted_at is null
                 and revoked_at is null and expires_at > now()) as n`,
      [orgId],
    );
    return Number(row.n);
  }

  private async row(orgId: string): Promise<OrgBillingRow> {
    const [org] = await this.db.query<OrgBillingRow>(
      `select plan, subscription_status, current_period_end, cancel_at_period_end, stripe_customer_id, stripe_subscription_id
         from organizations where id = $1`,
      [orgId],
    );
    if (!org) throw new NotFoundException('Workspace not found');
    return org;
  }

  async summary(orgId: string) {
    let org = await this.row(orgId);
    // The offline provider has no clock of its own: renew or end a period that has run out.
    if (this.provider instanceof FakeBillingProvider && org.stripe_customer_id) {
      const event = await this.provider.catchUp(org.stripe_customer_id);
      if (event) {
        await this.handleEvent(event);
        org = await this.row(orgId);
      }
    }
    const paid = org.plan !== 'free' && isRunning(org.subscription_status);
    return {
      plan: PLANS[org.plan],
      status: org.subscription_status,
      currentPeriodEnd: paid ? org.current_period_end : null,
      cancelAtPeriodEnd: paid && org.cancel_at_period_end,
      hasBillingAccount: org.stripe_customer_id !== null,
      hasSubscription: paid,
      paymentMethod: paid && org.stripe_customer_id ? await this.safe(() => this.provider.paymentMethod(org.stripe_customer_id!), null) : null,
      seats: { used: await this.seatsUsed(orgId), limit: seatLimit(org.plan) },
      provider: this.provider.name,
    };
  }

  async invoices(orgId: string) {
    const org = await this.row(orgId);
    if (!org.stripe_customer_id) return [];
    return this.provider.listInvoices(org.stripe_customer_id);
  }

  /** What a plan change would cost now and from the next renewal. Shown before the person confirms. */
  async preview(orgId: string, to: PlanId) {
    const org = await this.row(orgId);
    const from = org.plan;
    const seatsUsed = await this.seatsUsed(orgId);
    const running = isRunning(org.subscription_status) && from !== 'free';
    const dueNow = running && to !== 'free' ? prorate(from, to, org.current_period_end) : 0;
    return {
      from,
      to,
      // Positive: charged today. Negative: credited on the next invoice.
      dueNowCents: dueNow,
      nextAmountCents: PLANS[to].priceMonthly * 100,
      nextDate: running ? org.current_period_end : null,
      // Moving to Free keeps the paid plan until the period ends.
      endsAt: to === 'free' && running ? org.current_period_end : null,
      seats: { used: seatsUsed, limit: seatLimit(to) },
      fits: seatsUsed <= seatLimit(to),
      needsCheckout: !running && to !== 'free',
    };
  }

  /** Switches between paid plans, or schedules Free for the end of the period. */
  async changePlan(org: OrgContext, user: SessionUser, to: PlanId, ip?: string) {
    const row = await this.row(org.id);
    if (!row.stripe_subscription_id || !isRunning(row.subscription_status) || row.plan === 'free') {
      throw new ConflictException('This workspace has no paid plan yet. Choose one to go to checkout.');
    }
    if (to === row.plan) {
      if (row.cancel_at_period_end) return this.resume(org, user, ip);
      throw new ConflictException(`You're already on ${PLANS[to].name}.`);
    }
    if (to === 'free') return this.cancel(org, user, ip);
    const used = await this.seatsUsed(org.id);
    if (used > seatLimit(to)) {
      const extra = used - seatLimit(to);
      throw new ConflictException(
        `${PLANS[to].name} includes ${seatLimit(to)} seats and ${used} are in use. Remove ${extra} ${extra === 1 ? 'person or invitation' : 'people or invitations'} first.`,
      );
    }
    const state = await this.provider.changePlan(row.stripe_subscription_id, to);
    await this.db.transaction((tx) => this.applySubscription(tx, state, org.id, user.id, ip));
    return this.summary(org.id);
  }

  /** The plan stays until the end of the paid period, then the workspace moves to Free. */
  async cancel(org: OrgContext, user: SessionUser, ip?: string) {
    const row = await this.row(org.id);
    if (!row.stripe_subscription_id || !isRunning(row.subscription_status) || row.plan === 'free') {
      throw new BadRequestException('There is no paid plan to cancel.');
    }
    const state = await this.provider.setCancelAtPeriodEnd(row.stripe_subscription_id, true);
    await this.db.transaction(async (tx) => {
      await this.applySubscription(tx, state, org.id, user.id, ip);
      await this.audit.record(
        { orgId: org.id, actorUserId: user.id, action: 'billing.cancel_scheduled', target: row.plan, metadata: { endsAt: state.currentPeriodEnd }, ip },
        tx,
      );
    });
    return this.summary(org.id);
  }

  async resume(org: OrgContext, user: SessionUser, ip?: string) {
    const row = await this.row(org.id);
    if (!row.stripe_subscription_id || !row.cancel_at_period_end || !isRunning(row.subscription_status)) {
      throw new BadRequestException('Nothing to resume: the plan is not set to end.');
    }
    const state = await this.provider.setCancelAtPeriodEnd(row.stripe_subscription_id, false);
    await this.db.transaction(async (tx) => {
      await this.applySubscription(tx, state, org.id, user.id, ip);
      await this.audit.record({ orgId: org.id, actorUserId: user.id, action: 'billing.resumed', target: row.plan, ip }, tx);
    });
    return this.summary(org.id);
  }

  /** Ends the subscription right away, for deleting a workspace. Best effort: a failure is logged. */
  async endForDeletion(orgId: string) {
    const row = await this.row(orgId);
    if (!row.stripe_subscription_id || !isRunning(row.subscription_status)) return;
    try {
      await this.provider.setCancelAtPeriodEnd(row.stripe_subscription_id, true);
      if (this.provider instanceof FakeBillingProvider && row.stripe_customer_id) await this.provider.endNow(row.stripe_customer_id);
    } catch (err) {
      this.logger.error(`Could not cancel subscription ${row.stripe_subscription_id}: ${err instanceof Error ? err.message : err}`);
    }
  }

  private async safe<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
    try {
      return await fn();
    } catch (err) {
      this.logger.warn(err instanceof Error ? err.message : String(err));
      return fallback;
    }
  }

  async startCheckout(org: OrgContext, user: SessionUser, plan: Exclude<PlanId, 'free'>, ip?: string) {
    const [row] = await this.db.query<{ stripe_customer_id: string | null; subscription_status: string | null }>(
      'select stripe_customer_id, subscription_status from organizations where id = $1',
      [org.id],
    );
    if (org.plan !== 'free' && row.subscription_status && row.subscription_status !== 'canceled') {
      throw new ConflictException('This workspace already has a plan. Use "Change plan" instead.');
    }
    const base = `${this.config.appUrl}/app/billing`;
    const { url } = await this.provider.createCheckout({
      orgId: org.id,
      plan,
      customerId: row.stripe_customer_id,
      email: user.email,
      successUrl: `${base}?checkout=success`,
      cancelUrl: `${base}?checkout=cancelled`,
    });
    await this.audit.record({ orgId: org.id, actorUserId: user.id, action: 'billing.checkout_started', target: plan, ip });
    return { url };
  }

  async openPortal(orgId: string) {
    const [row] = await this.db.query<{ stripe_customer_id: string | null }>(
      'select stripe_customer_id from organizations where id = $1',
      [orgId],
    );
    if (!row.stripe_customer_id) throw new BadRequestException('This workspace has no billing account yet. Choose a plan first.');
    return this.provider.createPortal({ customerId: row.stripe_customer_id, returnUrl: `${this.config.appUrl}/app/billing` });
  }

  async handleWebhook(rawBody: Buffer | undefined, signature: string | undefined): Promise<WebhookResult> {
    if (!rawBody?.length) throw new BadRequestException('Empty webhook body');
    let event: BillingEvent;
    try {
      event = this.provider.parseWebhook(rawBody, signature);
    } catch {
      throw new BadRequestException('Webhook signature check failed');
    }
    return this.handleEvent(event);
  }

  /**
   * Idempotent: Stripe may send an event more than once, or out of order.
   * The event id is recorded under a row lock, and the plan is set from the
   * subscription's current state rather than from the event itself.
   */
  async handleEvent(event: BillingEvent): Promise<WebhookResult> {
    if (!HANDLED_EVENTS.has(event.type)) {
      await this.db.query('insert into billing_events (id, type, processed_at) values ($1, $2, now()) on conflict do nothing', [
        event.id,
        event.type,
      ]);
      return 'ignored';
    }
    // Read from Stripe before opening the transaction, so no lock waits on the network.
    const state = event.subscriptionId ? await this.provider.getSubscription(event.subscriptionId) : undefined;

    return this.db.transaction(async (tx) => {
      await tx.query('insert into billing_events (id, type) values ($1, $2) on conflict do nothing', [event.id, event.type]);
      const [seen] = await tx.query<{ processed_at: Date | null }>(
        'select processed_at from billing_events where id = $1 for update',
        [event.id],
      );
      if (seen.processed_at) return 'duplicate' as const;

      if (state) await this.applySubscription(tx, state, event.orgId);
      await tx.query('update billing_events set processed_at = now() where id = $1', [event.id]);
      return 'processed' as const;
    });
  }

  private async applySubscription(tx: Tx, state: SubscriptionState, eventOrgId?: string, actorUserId: string | null = null, ip?: string) {
    const orgId = state.orgId ?? eventOrgId;
    const [org] = await tx.query<{ id: string; plan: PlanId }>(
      orgId
        ? 'select id, plan from organizations where id = $1 for update'
        : 'select id, plan from organizations where stripe_customer_id = $1 for update',
      [orgId ?? state.customerId],
    );
    if (!org) {
      this.logger.warn(`No workspace for subscription ${state.id}; event recorded and skipped`);
      return;
    }
    const plan = planForStatus(state.status, state.plan);
    // On Free there is no renewal date, and nothing left to cancel.
    const running = plan !== 'free';
    await tx.query(
      `update organizations
          set plan = $2, subscription_status = $3, stripe_customer_id = $4, stripe_subscription_id = $5,
              current_period_end = $6, cancel_at_period_end = $7
        where id = $1`,
      [org.id, plan, state.status, state.customerId, state.id, running ? state.currentPeriodEnd : null, running && state.cancelAtPeriodEnd],
    );
    if (plan !== org.plan) {
      await this.audit.record(
        { orgId: org.id, actorUserId, action: 'billing.plan_changed', target: plan, metadata: { from: org.plan, to: plan, status: state.status }, ip },
        tx,
      );
    }
  }

  /** Offline demo: pays a fake checkout session for a workspace the caller owns. */
  async completeFakeCheckout(sessionId: string, user: SessionUser) {
    const provider = this.fake();
    const orgId = await provider.checkoutOrg(sessionId);
    if (!orgId) throw new NotFoundException('Checkout session not found or already used');
    await this.assertOwner(orgId, user.id);
    await this.handleEvent(await provider.completeCheckout(sessionId));
    return { orgId };
  }

  /** Offline demo: ends the subscription today, as if its paid period had run out. */
  async cancelFake(orgId: string, user: SessionUser) {
    await this.assertOwner(orgId, user.id);
    const [org] = await this.db.query<{ stripe_customer_id: string | null }>(
      'select stripe_customer_id from organizations where id = $1',
      [orgId],
    );
    const provider = this.fake();
    if (!org?.stripe_customer_id || !(await provider.activeFor(org.stripe_customer_id))) throw new BadRequestException('No subscription to cancel');
    await this.handleEvent(await provider.endNow(org.stripe_customer_id));
  }

  /** Offline demo portal: which workspace a demo customer belongs to, for an owner of it. */
  async fakeCustomerOrg(customerId: string, user: SessionUser) {
    this.fake();
    const [org] = await this.db.query<{ id: string; name: string }>('select id, name from organizations where stripe_customer_id = $1', [customerId]);
    if (!org) throw new NotFoundException('Billing account not found');
    await this.assertOwner(org.id, user.id);
    return { orgId: org.id, orgName: org.name, summary: await this.summary(org.id), invoices: await this.invoices(org.id) };
  }

  private fake(): FakeBillingProvider {
    if (!(this.provider instanceof FakeBillingProvider)) throw new NotFoundException();
    return this.provider;
  }

  private async assertOwner(orgId: string, userId: string) {
    const [m] = await this.db.query<{ role: string }>('select role from memberships where org_id = $1 and user_id = $2', [orgId, userId]);
    if (m?.role !== 'owner') throw new NotFoundException('Workspace not found');
  }
}

/** Statuses in which a subscription is still running and can be changed. */
function isRunning(status: string | null): boolean {
  return status !== null && ['active', 'trialing', 'past_due'].includes(status);
}
