import { test as setup } from '@playwright/test';

/*
 * Signs in once per person and saves the session, because the API allows only a few
 * sign-ins a minute. The tests reuse the saved sessions.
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
