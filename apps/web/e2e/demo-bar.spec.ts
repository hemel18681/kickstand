import { expect, test, type Page } from '@playwright/test';

/*
 * The "Live demo" bar sits above the app on the hosted demo. It used to share the shell's
 * wrapping flex lines with the side menu and the page, so on short pages (Inbox, Activity)
 * the leftover screen height was split between them and the bar grew tall.
 * It must keep the same natural height on every page, short or long, on desktop and phone,
 * while the side menu still reaches the bottom of the screen.
 */

const APP_PAGES = ['/app', '/app/inbox', '/app/team', '/app/billing', '/app/activity', '/app/developers', '/app/settings'];

// Sessions saved by sign-in.setup.ts.
const MAYA = 'e2e/.auth/maya.json';
const FOUNDER = 'e2e/.auth/founder.json';

async function barHeightOn(page: Page, path: string) {
  await page.goto(path);
  const bar = page.locator('.demo-bar');
  await expect(bar).toBeVisible();
  // Let the page finish loading its data (its heading shows, the loading spinner is gone),
  // so a page that grows later is measured at its final size.
  await expect(page.locator('main h1').first()).toBeVisible();
  await expect(page.locator('main [role="status"]')).toHaveCount(0);
  const box = await bar.boundingBox();
  if (!box) throw new Error(`No demo bar on ${path}`);
  return box.height;
}

for (const view of [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'phone', width: 390, height: 844 },
]) {
  test.describe(`demo bar on ${view.name}`, () => {
    test('keeps the same thin height on short and long pages', async ({ browser }) => {
      const page = await (await browser.newContext({ storageState: MAYA, viewport: view })).newPage();
      const heights: Record<string, number> = {};
      for (const path of APP_PAGES) heights[path] = await barHeightOn(page, path);

      const reference = heights['/app/developers'];
      // One line of text plus padding on desktop; the phone may wrap the sentence onto a few lines.
      expect(reference).toBeLessThan(view.name === 'desktop' ? 60 : 140);
      for (const [path, height] of Object.entries(heights)) {
        expect(Math.abs(height - reference), `${path} bar is ${height}px, Developers is ${reference}px`).toBeLessThanOrEqual(1);
      }
    });

    test('keeps the same height in the admin panel', async ({ browser }) => {
      const page = await (await browser.newContext({ storageState: FOUNDER, viewport: view })).newPage();
      const admin = await barHeightOn(page, '/admin');
      expect(admin).toBeLessThan(view.name === 'desktop' ? 60 : 140);
    });
  });
}

test('the side menu still reaches the bottom of the screen on a short page', async ({ browser }) => {
  const page = await (await browser.newContext({ storageState: MAYA, viewport: { width: 1440, height: 900 } })).newPage();
  await page.goto('/app/inbox');
  await expect(page.locator('main h1').first()).toBeVisible();
  const sidebar = await page.locator('.sidebar').boundingBox();
  if (!sidebar) throw new Error('No side menu');
  expect(sidebar.y + sidebar.height).toBeGreaterThanOrEqual(899);
});
