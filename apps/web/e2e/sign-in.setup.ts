import { test as setup } from '@playwright/test';

/*
 * Signs in once per person and saves the session, because the API allows only a few
 * sign-ins a minute. The tests reuse the saved sessions. It also signs up one visitor with
 * their own account, to check what the demo shows someone who isn't a sample person.
 */
const PEOPLE = [
  { firstName: 'Maya', landing: /\/app$/, file: 'e2e/.auth/maya.json' },
  { firstName: 'Demo', landing: /\/admin$/, file: 'e2e/.auth/founder.json' },
];

for (const person of PEOPLE) {
  setup(`sign in as ${person.firstName}`, async ({ page }) => {
    await page.goto('/demo');
    await page.getByRole('button', { name: `Sign in as ${person.firstName}` }).click();
    await page.waitForURL(person.landing);
    await page.context().storageState({ path: person.file });
  });
}

setup('sign up with an own account', async ({ page }) => {
  await page.goto('/sign-up');
  await page.getByLabel('Your name').fill('Visitor Own');
  await page.getByLabel('Work email').fill(`visitor-${Date.now()}@example.com`);
  await page.getByLabel('Password', { exact: true }).fill('visitor-password-1');
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.waitForURL(/\/app$/);
  await page.context().storageState({ path: 'e2e/.auth/own.json' });
});
