/**
 * Hosted demo only: wipes every account and workspace and puts the demo data back.
 * Run it on a schedule (a nightly cron job or a Render cron service):
 *
 *   node dist/scripts/reset-demo.js
 *
 * It refuses to run unless PUBLIC_DEMO=true, so it can't empty a real database by mistake.
 */
import { openDb, seedDemo } from './seed';

const TABLES = [
  'webhook_deliveries', 'webhooks', 'api_keys', 'fake_invoices', 'fake_subscriptions', 'fake_checkout_sessions',
  'login_challenges', 'recovery_codes', 'outbox_emails', 'audit_logs', 'billing_events', 'invitations',
  'memberships', 'email_tokens', 'sessions', 'organizations', 'users',
];

async function main() {
  const db = await openDb(); // also reads the repository's .env for local runs
  if (!['true', '1'].includes(process.env.PUBLIC_DEMO ?? '')) {
    await db.close();
    throw new Error('reset-demo only runs with PUBLIC_DEMO=true. It deletes every account.');
  }
  await db.exec(`truncate ${TABLES.join(', ')} cascade`);
  await seedDemo(db);
  console.log('Demo data reset.');
  await db.close();
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
