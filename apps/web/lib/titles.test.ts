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

test('every page folder gives its tab a title, so no page borrows the Overview title', async () => {
  const { readdirSync, existsSync, readFileSync } = await import('node:fs');
  const { join, relative } = await import('node:path');
  const appDir = new URL('../app/', import.meta.url).pathname;
  const missing: string[] = [];
  const walk = (dir: string, inherited: boolean) => {
    const files = readdirSync(dir);
    const titled = ['layout.tsx', 'page.tsx'].some((f) => files.includes(f) && /export const metadata/.test(readFileSync(join(dir, f), 'utf8')));
    const route = '/' + relative(appDir, dir).replace(/\\/g, '/');
    // The root and the /app and /admin groups only set a default; their sub-pages need their own.
    const ownsTitle = titled && !['/', '/app', '/admin'].includes(route === '/' ? '/' : route);
    if (files.includes('page.tsx') && !ownsTitle && !inherited && !['/', '/app', '/admin'].includes(route)) missing.push(route);
    for (const f of files) if (existsSync(join(dir, f)) && !f.includes('.')) walk(join(dir, f), inherited || ownsTitle);
  };
  walk(appDir, false);
  assert.deepEqual(missing, []);
});
