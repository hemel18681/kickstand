import { defineConfig } from '@playwright/test';

/**
 * Browser tests against a running app: the API started with PUBLIC_DEMO=true and seeded,
 * and the web app on BASE_URL (default http://localhost:3000). CI starts both; locally run
 * `npm run seed`, start the API with PUBLIC_DEMO=true, start the web app, then `npm run test:e2e -w apps/web`.
 * CHROMIUM_PATH points at a Chromium of your own when Playwright's download isn't available.
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  workers: 1,
  reporter: process.env.CI ? 'github' : 'list',
  projects: [
    { name: 'sign-in', testMatch: /sign-in\.setup\.ts/ },
    { name: 'layout', dependencies: ['sign-in'] },
  ],
  use: {
    baseURL: process.env.BASE_URL ?? 'http://localhost:3000',
    launchOptions: process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] } : undefined,
  },
});
