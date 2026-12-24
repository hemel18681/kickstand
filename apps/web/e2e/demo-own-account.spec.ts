import { expect, test } from '@playwright/test';

/*
 * On the hosted demo a visitor can also sign up with their own account. For them the demo bar
 * is a short note with no "Switch person" (switching would sign them out), and the /demo picker
 * says who is signed in and how to get back, so it doesn't look like a sign-out.
 */

const MAYA = 'e2e/.auth/maya.json';
const OWN = 'e2e/.auth/own.json';

for (const view of [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'phone', width: 390, height: 844 },
]) {
  test(`own account: short demo note without Switch person (${view.name})`, async ({ browser }) => {
    const page = await (await browser.newContext({ storageState: OWN, viewport: view })).newPage();
    await page.goto('/app/settings');
    const bar = page.locator('.demo-bar');
    await expect(bar).toHaveText(/Demo site\. Data resets every night\./);
    await expect(bar.getByRole('link', { name: 'Switch person' })).toHaveCount(0);
    const box = await bar.boundingBox();
    expect(box!.height).toBeLessThan(60);
  });
}

test('sample person: full demo note with Switch person', async ({ browser }) => {
  const page = await (await browser.newContext({ storageState: MAYA })).newPage();
  await page.goto('/app');
  const bar = page.locator('.demo-bar');
  await expect(bar).toContainText('Live demo.');
  await expect(bar.getByRole('link', { name: 'Switch person' })).toHaveAttribute('href', '/demo');
});

test('the demo picker says who is signed in and links back', async ({ browser }) => {
  const page = await (await browser.newContext({ storageState: OWN })).newPage();
  await page.goto('/demo');
  const note = page.locator('.signed-in-note');
  await expect(note).toContainText("You're signed in as Visitor Own");
  await expect(note).toContainText('signs you out of this account');
  await note.getByRole('link', { name: 'Back to your workspace' }).click();
  await page.waitForURL(/\/app$/);
  await expect(page.locator('.demo-bar')).toContainText('Demo site.');
});

test('the demo picker shows no signed-in note to a signed-out visitor', async ({ page }) => {
  await page.goto('/demo');
  await expect(page.getByRole('button', { name: 'Sign in as Maya' })).toBeVisible();
  await expect(page.locator('.signed-in-note')).toHaveCount(0);
});
