import assert from 'node:assert/strict';
import { test } from 'node:test';
import { activeItem, inboxLabel, navItems, pageTitle } from './nav.ts';

const labels = (items: { label: string }[]) => items.map((i) => i.label);

test('members get no activity log or developer settings in the menu', () => {
  assert.deepEqual(labels(navItems({ role: 'member', inbox: 'off', platformAdmin: false })), ['Overview', 'Team', 'Billing', 'Settings']);
  assert.deepEqual(labels(navItems({ role: 'admin', inbox: 'off', platformAdmin: false })), ['Overview', 'Team', 'Billing', 'Activity', 'Developers', 'Settings']);
});

test('someone with no workspace yet only gets pages that work without one', () => {
  assert.deepEqual(labels(navItems({ inbox: 'off', platformAdmin: false })), ['Overview', 'Settings']);
  // A platform admin with no workspace lands on the admin panel instead of an empty overview.
  assert.deepEqual(labels(navItems({ inbox: 'off', platformAdmin: true })), ['Settings', 'Admin panel']);
});

test('the inbox link shows only when the server keeps an inbox', () => {
  assert.ok(!labels(navItems({ role: 'owner', inbox: 'off', platformAdmin: false })).some((l) => l.includes('inbox')));
  assert.ok(labels(navItems({ role: 'owner', inbox: 'local', platformAdmin: false })).includes('Dev inbox'));
  const all = navItems({ role: 'owner', inbox: 'demo', platformAdmin: true });
  assert.deepEqual(labels(all).slice(-2), ['Demo inbox', 'Admin panel']);
  assert.equal(all.at(-1)?.group, 'platform');
  assert.equal(inboxLabel('local'), 'Dev inbox');
});

test('the phone top bar names the page you are on', () => {
  const items = navItems({ role: 'owner', inbox: 'off', platformAdmin: true });
  assert.equal(pageTitle('/app', items), 'Overview');
  assert.equal(pageTitle('/app/billing', items), 'Billing');
  assert.equal(pageTitle('/admin', items), 'Admin panel');
  assert.equal(pageTitle('/admin/workspaces/123', items), 'Admin panel');
  assert.equal(pageTitle('/app/team/invite', items), 'Team');
  assert.equal(pageTitle('/app/unknown', items), 'Kickstand');
});

test('a detail page lights up its parent menu item', () => {
  const items = navItems({ role: 'owner', inbox: 'local', platformAdmin: true });
  assert.equal(activeItem('/admin/workspaces/123', items)?.href, '/admin');
  assert.equal(activeItem('/app/team', items)?.href, '/app/team');
  assert.equal(activeItem('/app/somewhere-else', items), undefined);
});
