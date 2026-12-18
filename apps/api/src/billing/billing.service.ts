import { BadRequestException, ConflictException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { AppConfig, CONFIG } from '../config';
import type { OrgContext, SessionUser } from '../common/request';
import { DB, Db } from '../db/db';
import { BILLING_PROVIDER, BillingEvent, BillingProvider, HANDLED_EVENTS, SubscriptionState } from './billing.provider';
import { PlanId, planForStatus, PLANS, seatLimit } from './plans';

export type WebhookResult = 'processed' | 'duplicate' | 'ignored';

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

  async summary(orgId: string) {
    const [org] = await this.db.query<{
      plan: PlanId;
      subscription_status: string | null;
      current_period_end: Date | null;
      cancel_at_period_end: boolean;
      stripe_customer_id: string | null;
    }>(
      'select plan, subscription_status, current_period_end, cancel_at_period_end, stripe_customer_id from organizations where id = $1',
      [orgId],
    );
    return {
      plan: PLANS[org.plan],
      status: org.subscription_status,
      currentPeriodEnd: org.current_period_end,
      cancelAtPeriodEnd: org.cancel_at_period_end,
      hasBillingAccount: org.stripe_customer_id !== null,
      seats: { used: await this.seatsUsed(orgId), limit: seatLimit(org.plan) },
      provider: this.provider.name,
    };
  }

  async startCheckout(org: OrgContext, user: SessionUser, plan: Exclude<PlanId, 'free'>, ip?: string) {
    const [row] = await this.db.query<{ stripe_customer_id: string | null; subscription_status: string | null }>(
      'select stripe_customer_id, subscription_status from organizations where id = $1',
      [org.id],
    );
    if (org.plan !== 'free' && row.subscription_status && row.subscription_status !== 'canceled') {
      throw new ConflictException('This workspace already has a subscription. Change plans in the billing portal.');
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

  private async applySubscription(tx: Parameters<Parameters<Db['transaction']>[0]>[0], state: SubscriptionState, eventOrgId?: string) {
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
    await tx.query(
      `update organizations
          set plan = $2, subscription_status = $3, stripe_customer_id = $4, stripe_subscription_id = $5,
              current_period_end = $6, cancel_at_period_end = $7
        where id = $1`,
      [org.id, plan, state.status, state.customerId, state.id, state.currentPeriodEnd, state.cancelAtPeriodEnd],
    );
    if (plan !== org.plan) {
      await this.audit.record(
        { orgId: org.id, actorUserId: null, action: 'billing.plan_changed', target: plan, metadata: { from: org.plan, to: plan, status: state.status } },
        tx,
      );
    }
  }

  /** Offline demo: pays a fake checkout session for a workspace the caller owns. */
  async completeFakeCheckout(sessionId: string, user: SessionUser) {
    const provider = this.fake();
    const orgId = provider.checkoutOrg(sessionId);
    if (!orgId) throw new NotFoundException('Checkout session not found or already used');
    await this.assertOwner(orgId, user.id);
    await this.handleEvent(provider.completeCheckout(sessionId));
    return { orgId };
  }

  async cancelFake(orgId: string, user: SessionUser) {
    await this.assertOwner(orgId, user.id);
    const [org] = await this.db.query<{ stripe_customer_id: string | null }>(
      'select stripe_customer_id from organizations where id = $1',
      [orgId],
    );
    const provider = this.fake();
    if (!org?.stripe_customer_id || !provider.hasActive(org.stripe_customer_id)) throw new BadRequestException('No subscription to cancel');
    await this.handleEvent(provider.cancel(org.stripe_customer_id));
  }

  private fake() {
    if (this.provider.name !== 'fake') throw new NotFoundException();
    return this.provider as import('./fake.provider').FakeBillingProvider;
  }

  private async assertOwner(orgId: string, userId: string) {
    const [m] = await this.db.query<{ role: string }>('select role from memberships where org_id = $1 and user_id = $2', [orgId, userId]);
    if (m?.role !== 'owner') throw new NotFoundException('Workspace not found');
  }
}
