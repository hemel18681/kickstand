import { planForStatus, PLANS, seatLimit } from '../src/billing/plans';

describe('plans', () => {
  it('match the pricing in the plan doc', () => {
    expect([PLANS.free.seats, PLANS.pro.seats, PLANS.business.seats]).toEqual([3, 10, 50]);
    expect([PLANS.pro.priceMonthly, PLANS.business.priceMonthly]).toEqual([19, 49]);
    expect(seatLimit('pro')).toBe(10);
  });

  it('keep paid features while Stripe retries a card, and drop them once the subscription ends', () => {
    expect(planForStatus('active', 'pro')).toBe('pro');
    expect(planForStatus('trialing', 'business')).toBe('business');
    expect(planForStatus('past_due', 'pro')).toBe('pro');
    expect(planForStatus('canceled', 'pro')).toBe('free');
    expect(planForStatus('unpaid', 'pro')).toBe('free');
    expect(planForStatus('incomplete_expired', 'business')).toBe('free');
  });
});
