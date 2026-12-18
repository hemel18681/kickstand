import assert from 'node:assert/strict';
import { test } from 'node:test';
import { navItems } from './nav.ts';
import { TITLES } from './titles.ts';

test('every menu page has a tab title that matches its menu label', () => {
  for (const item of navItems({ role: 'owner', demo: true, platformAdmin: true })) {
    assert.equal(TITLES[item.href as keyof typeof TITLES], item.label, item.href);
  }
});

test('tab titles are short and unique', () => {
  const values = Object.values(TITLES);
  assert.equal(new Set(values).size, values.length);
  for (const v of values) assert.ok(v.length <= 30, v);
});
