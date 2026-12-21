import assert from 'node:assert/strict';
import { test } from 'node:test';
import { navItems } from './nav.ts';
import { TITLES } from './titles.ts';

test('every menu page has a tab title that matches its menu label', () => {
  for (const item of navItems({ role: 'owner', inbox: 'local', platformAdmin: true })) {
    const title = TITLES[item.href as keyof typeof TITLES];
    // The inbox link is named for the server it runs on (Demo inbox, Dev inbox); its tab says Inbox.
    if (item.href === '/app/inbox') assert.ok(item.label.endsWith('inbox') && title === 'Inbox');
    else assert.equal(title, item.label, item.href);
  }
});

test('tab titles are short and unique', () => {
  const values = Object.values(TITLES);
  assert.equal(new Set(values).size, values.length);
  for (const v of values) assert.ok(v.length <= 30, v);
});
