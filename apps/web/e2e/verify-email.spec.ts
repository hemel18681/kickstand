import { expect, test } from '@playwright/test';

/*
 * Opening a confirm-email link a second time (a second click in the inbox, a mail scanner
 * that opened it first, an older link) used to show "We couldn't confirm your email", and
 * "Send me a new link" then answered "Your email is already verified" in a red error box.
 * A confirmed email must always read as confirmed.
 */

// Signed up in sign-in.setup.ts and not confirmed yet; its confirm email waits in the demo inbox.
const OWN = 'e2e/.auth/own.json';

test.describe.configure({ mode: 'serial' });

test('the first open confirms, a second open says it is confirmed', async ({ browser }) => {
  const page = await (await browser.newContext({ storageState: OWN })).newPage();
  const verifyCalls: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/api/auth/verify-email')) verifyCalls.push(r.url());
  });

  await page.goto('/app/inbox');
  await page.getByRole('link', { name: 'Confirm email' }).first().click();
  await expect(page.getByRole('heading', { name: 'Email confirmed' })).toBeVisible();
  expect(verifyCalls).toHaveLength(1);

  await page.goto('/app/inbox');
  await page.getByRole('link', { name: 'Confirm email' }).first().click();
  await expect(page.getByRole('heading', { name: 'Your email is confirmed' })).toBeVisible();
  await expect(page.getByText("We couldn't confirm your email")).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Send me a new link' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Go to your workspace' })).toBeVisible();
});

test('a broken link while signed in and confirmed still reads as confirmed', async ({ browser }) => {
  const page = await (await browser.newContext({ storageState: OWN })).newPage();
  await page.goto('/verify-email?token=not-a-real-link');
  await expect(page.getByRole('heading', { name: 'Your email is confirmed' })).toBeVisible();
});

test('a broken link while signed out explains it once and offers a way forward', async ({ page }) => {
  await page.goto('/verify-email?token=not-a-real-link');
  await expect(page.getByRole('heading', { name: "We couldn't confirm your email" })).toBeVisible();
  // The reason shows once, not in an error box and again in a paragraph under it.
  await expect(page.getByText(/expired or was already used/)).toHaveCount(1);
  await page.getByRole('button', { name: 'Send me a new link' }).click();
  await expect(page.getByRole('link', { name: 'Sign in to send a new link' })).toBeVisible();
});
