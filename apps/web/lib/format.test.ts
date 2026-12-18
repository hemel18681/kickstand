import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PLANS } from '../../api/src/billing/plans.ts';
import { ApiError, toApiError } from './api.ts';
import { describeActivity, initials, invitableRoles, linkIn, memberActions, seatPercent, timeAgo } from './format.ts';
import { PRICING } from './plans.ts';

const entry = (action: string, target: string | null, metadata: Record<string, unknown> = {}) => ({
  id: '1',
  action,
  target,
  metadata,
  createdAt: '2026-12-01T00:00:00Z',
  actor: { name: 'Tomás Ortega', email: 'tomas@example.com' },
});

test('describeActivity reads like a sentence', () => {
  assert.equal(describeActivity(entry('member.invited', 'sam@example.com', { role: 'member' })), 'Tomás Ortega invited sam@example.com as member');
  assert.equal(describeActivity(entry('member.role_changed', 'sam@example.com', { from: 'member', to: 'admin' })), 'Tomás Ortega made sam@example.com an admin');
  assert.equal(describeActivity(entry('member.role_changed', 'sam@example.com', { from: 'admin', to: 'member' })), 'Tomás Ortega made sam@example.com a member');
  assert.equal(describeActivity({ ...entry('billing.plan_changed', 'pro'), actor: null }), 'Plan changed to Pro');
  assert.equal(describeActivity(entry('something.new', 'x')), 'Tomás Ortega: something.new (x)');
});

test('timeAgo moves from minutes to dates', () => {
  const now = new Date('2026-12-15T12:00:00Z');
  assert.equal(timeAgo('2026-12-15T11:59:40Z', now), 'just now');
  assert.equal(timeAgo('2026-12-15T11:00:00Z', now), '1 hour ago');
  assert.equal(timeAgo('2026-12-13T12:00:00Z', now), '2 days ago');
  assert.equal(timeAgo('2026-10-01T12:00:00Z', now), 'Oct 1, 2026');
});

test('member actions follow the API rules', () => {
  assert.deepEqual(memberActions('owner', 'owner', true, 1), { changeRole: false, remove: false, lastOwner: true });
  assert.deepEqual(memberActions('owner', 'owner', false, 2), { changeRole: true, remove: true, lastOwner: false });
  assert.equal(memberActions('admin', 'member', false, 1).remove, true);
  assert.equal(memberActions('admin', 'admin', false, 1).remove, false);
  assert.equal(memberActions('admin', 'admin', true, 1).remove, true);
  assert.equal(memberActions('member', 'member', false, 1).remove, false);
  assert.deepEqual(invitableRoles('admin'), ['member', 'admin']);
  assert.deepEqual(invitableRoles('member'), []);
});

test('small helpers', () => {
  assert.equal(initials('Maya Chen'), 'MC');
  assert.equal(initials('  priya  '), 'P');
  assert.equal(seatPercent(5, 10), 50);
  assert.equal(seatPercent(12, 10), 100);
  assert.equal(
    linkIn('Hi,\n\nConfirm: http://localhost:3000/verify-email?token=abc123\n\nThanks', '/verify-email'),
    'http://localhost:3000/verify-email?token=abc123',
  );
});

test('API errors keep the message and field errors', () => {
  const e = toApiError(400, { message: 'Check the form', fields: { email: 'Enter a valid email' } });
  assert.ok(e instanceof ApiError);
  assert.equal(e.message, 'Check the form');
  assert.deepEqual(e.fields, { email: 'Enter a valid email' });
  assert.equal(toApiError(429, undefined).message, 'Too many attempts. Wait a minute and try again.');
});

test('the pricing page shows the same plans the API enforces', () => {
  assert.deepEqual(
    PRICING.map((p) => ({ id: p.id, price: p.priceMonthly, seats: p.seats })),
    Object.values(PLANS).map((p) => ({ id: p.id, price: p.priceMonthly, seats: p.seats })),
  );
});
