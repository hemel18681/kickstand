import type { Plan } from './types.ts';

/**
 * What the public pricing page shows. The API's billing/plans.ts is the source of truth
 * for limits; a test fails if the two drift apart.
 */
export const PRICING: Plan[] = [
  { id: 'free', name: 'Free', priceMonthly: 0, seats: 3, features: ['Roles and invitations', 'Audit log (30 days shown)', 'Community support'] },
  { id: 'pro', name: 'Pro', priceMonthly: 19, seats: 10, features: ['Everything in Free', 'Full audit log', 'Email support'] },
  { id: 'business', name: 'Business', priceMonthly: 49, seats: 50, features: ['Everything in Pro', 'Priority support', 'Invoices for your finance team'] },
];
