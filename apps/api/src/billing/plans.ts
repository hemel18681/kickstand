export type PlanId = 'free' | 'pro' | 'business';

export interface Plan {
  id: PlanId;
  name: string;
  /** US dollars per month, shown on the pricing page. Stripe holds the real price. */
  priceMonthly: number;
  /** Members plus pending invitations. */
  seats: number;
  features: string[];
}

/** Edit this list to change plans; the Stripe price ids come from settings. */
export const PLANS: Record<PlanId, Plan> = {
  free: {
    id: 'free',
    name: 'Free',
    priceMonthly: 0,
    seats: 3,
    features: ['Up to 3 seats', 'Roles and invitations', 'Audit log (30 days shown)'],
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    priceMonthly: 19,
    seats: 10,
    features: ['Up to 10 seats', 'Everything in Free', 'Full audit log', 'Email support'],
  },
  business: {
    id: 'business',
    name: 'Business',
    priceMonthly: 49,
    seats: 50,
    features: ['Up to 50 seats', 'Everything in Pro', 'Priority support', 'Invoices for your finance team'],
  },
};

export const PAID_PLANS: PlanId[] = ['pro', 'business'];

export function seatLimit(plan: PlanId): number {
  return PLANS[plan].seats;
}

/** Stripe statuses that keep paid features on. `past_due` keeps them while Stripe retries the card. */
export function planForStatus(status: string, plan: PlanId): PlanId {
  return ['active', 'trialing', 'past_due'].includes(status) ? plan : 'free';
}
