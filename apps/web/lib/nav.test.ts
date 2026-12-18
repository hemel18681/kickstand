import assert from 'node:assert/strict';
import { test } from 'node:test';
import { navItems, pageTitle } from './nav.ts';

const labels = (items: { label: string }[]) => items.map((i) => i.label);

test('members do not get the activity log in the menu', () => {
  assert.deepEqual(labels(navItems({ role: 'member', demo: false, platformAdmin: false })), ['Overview', 'Team', 'Billing', 'Settings']);
  assert.deepEqual(labels(navItems({ role: 'admin', demo: false, platformAdmin: false })), ['Overview', 'Team', 'Billing', 'Activity', 'Settings']);
});

test('someone with no workspace yet gets no activity link', () => {
  assert.ok(!labels(navItems({ demo: false, platformAdmin: false })).includes('Activity'));
});

test('demo inbox and admin panel appear only when switched on', () => {
  const all = navItems({ role: 'owner', demo: true, platformAdmin: true });
  assert.deepEqual(labels(all).slice(-2), ['Demo inbox', 'Admin panel']);
  assert.equal(all.at(-1)?.group, 'platform');
  assert.ok(!labels(navItems({ role: 'owner', demo: false, platformAdmin: false })).includes('Admin panel'));
});

test('the phone top bar names the page you are on', () => {
  const items = navItems({ role: 'owner', demo: false, platformAdmin: true });
  assert.equal(pageTitle('/app', items), 'Overview');
  assert.equal(pageTitle('/app/billing', items), 'Billing');
  assert.equal(pageTitle('/admin', items), 'Admin panel');
  assert.equal(pageTitle('/app/team/invite', items), 'Team');
  assert.equal(pageTitle('/app/unknown', items), 'Kickstand');
});
