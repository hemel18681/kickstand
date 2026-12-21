/**
 * Demo data for screenshots and the live demo. Safe to run twice: it stops if the
 * demo workspace already exists.
 *
 *   npm run seed                      # PGlite in apps/api/.data (development)
 *   node dist/scripts/seed.js         # inside the API container
 *   DATABASE_URL=postgres://... npm run seed
 *
 * Every demo account uses the password below. founder@kickstand.dev is a platform
 * admin, so it opens the admin panel.
 */
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadConfig } from '../config';
import { hashPassword, sha256 } from '../common/crypto';
import { createDb, Db, Queryable } from '../db/db';
import { migrate } from '../db/migrate';
import { DEMO_PASSWORD, DEMO_PEOPLE } from '../demo';

export { DEMO_PASSWORD };

const people = DEMO_PEOPLE;

const daysAgo = (n: number) => new Date(Date.now() - n * 24 * 3600 * 1000);

/** Opens the database the API would use (reading the repository's .env for local runs) and migrates it. */
export async function openDb() {
  const envFile = resolve(__dirname, '../../../../.env');
  if (process.env.NODE_ENV !== 'production' && existsSync(envFile)) process.loadEnvFile(envFile);
  const config = loadConfig();
  const db = createDb(config.databaseUrl, config.pgliteDir);
  await migrate(db);
  return db;
}

async function main() {
  const db = await openDb();
  const added = await seedDemo(db);
  console.log(added ? `Demo data added. Sign in as maya@northwind.example (owner) with password "${DEMO_PASSWORD}".` : 'Demo data is already there. Nothing to do.');
  if (added) console.log('Others: tomas@ (admin), priya@ and sam@ (members), lena@brightside.example, founder@kickstand.dev (platform admin).');
  await db.close();
}

/** Adds the demo people and workspaces. Returns false when they are already there. */
export async function seedDemo(db: Db): Promise<boolean> {
  const [exists] = await db.query(`select 1 from organizations where slug = 'northwind-studio'`);
  if (exists) return false;

  const hash = await hashPassword(DEMO_PASSWORD);
  await db.transaction(async (tx) => {
    const ids: Record<string, string> = {};
    for (const p of people) {
      const [u] = await tx.query<{ id: string }>(
        `insert into users (email, name, password_hash, email_verified_at, is_platform_admin, created_at)
         values ($1, $2, $3, $4, $5, $4) returning id`,
        [p.email, p.name, hash, daysAgo(40), p.admin],
      );
      ids[p.key] = u.id;
    }

    const org = async (name: string, slug: string, plan: string, extra: Partial<Record<'customer' | 'sub' | 'status', string>> = {}) => {
      const [o] = await tx.query<{ id: string }>(
        `insert into organizations (name, slug, plan, subscription_status, stripe_customer_id, stripe_subscription_id, current_period_end, created_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
        [name, slug, plan, extra.status ?? null, extra.customer ?? null, extra.sub ?? null, plan === 'free' ? null : daysAgo(-18), daysAgo(38)],
      );
      return o.id;
    };
    const northwind = await org('Northwind Studio', 'northwind-studio', 'pro', { customer: 'cus_demo_northwind', sub: 'sub_demo_northwind', status: 'active' });
    const brightside = await org('Brightside Labs', 'brightside-labs', 'free');
    // Northwind is past its getting-started list; Brightside still shows it.
    await tx.query(`update organizations set setup = '{"hidden": true}' where id = $1`, [northwind]);

    // The offline billing provider's copy of Northwind's subscription, so "Change plan" and
    // "Cancel" work on it. With real Stripe these rows are simply never read.
    await tx.query(
      `insert into fake_subscriptions (id, customer_id, org_id, plan, status, current_period_end, created_at)
       values ('sub_demo_northwind', 'cus_demo_northwind', $1, 'pro', 'active', $2, $3)`,
      [northwind, daysAgo(-18), daysAgo(25)],
    );
    await tx.query(
      `insert into fake_invoices (id, customer_id, number, description, amount_cents, status, created_at)
       values ($1, 'cus_demo_northwind', $2, 'Pro plan, 30 days', 1900, 'paid', $3)`,
      ['in_demo_northwind_1', 'DEMO-WIND-0001', daysAgo(25)],
    );

    const member = (orgId: string, userId: string, role: string, when: number) =>
      tx.query('insert into memberships (org_id, user_id, role, created_at) values ($1, $2, $3, $4)', [orgId, userId, role, daysAgo(when)]);
    await member(northwind, ids.maya, 'owner', 38);
    await member(northwind, ids.tom, 'admin', 30);
    await member(northwind, ids.priya, 'member', 21);
    await member(northwind, ids.sam, 'member', 6);
    await member(brightside, ids.lena, 'owner', 12);
    await member(brightside, ids.maya, 'member', 9);

    // One pending invitation, so the team screen shows that state. Its link is not usable.
    await tx.query(
      `insert into invitations (org_id, email, role, token_hash, invited_by, expires_at, created_at)
       values ($1, 'jordan@northwind.example', 'member', $2, $3, $4, $5)`,
      [northwind, sha256(randomBytes(32).toString('hex')), ids.tom, daysAgo(-5), daysAgo(2)],
    );

    const log = (q: Queryable, orgId: string, actor: string | null, action: string, target: string, when: number, metadata: object = {}) =>
      q.query('insert into audit_logs (org_id, actor_user_id, action, target, metadata, created_at) values ($1, $2, $3, $4, $5, $6)', [
        orgId,
        actor,
        action,
        target,
        JSON.stringify(metadata),
        daysAgo(when),
      ]);
    await log(tx, northwind, ids.maya, 'org.created', 'Northwind Studio', 38);
    await log(tx, northwind, ids.maya, 'member.invited', 'tomas@northwind.example', 31, { role: 'admin' });
    await log(tx, northwind, ids.tom, 'member.joined', 'tomas@northwind.example', 30, { role: 'admin' });
    await log(tx, northwind, ids.maya, 'billing.checkout_started', 'pro', 25);
    await log(tx, northwind, null, 'billing.plan_changed', 'pro', 25, { from: 'free', to: 'pro', status: 'active' });
    await log(tx, northwind, ids.tom, 'member.invited', 'priya@northwind.example', 22, { role: 'member' });
    await log(tx, northwind, ids.priya, 'member.joined', 'priya@northwind.example', 21, { role: 'member' });
    await log(tx, northwind, ids.tom, 'member.invited', 'sam@northwind.example', 7, { role: 'member' });
    await log(tx, northwind, ids.sam, 'member.joined', 'sam@northwind.example', 6, { role: 'member' });
    await log(tx, northwind, ids.tom, 'member.invited', 'jordan@northwind.example', 2, { role: 'member' });
    await log(tx, brightside, ids.lena, 'org.created', 'Brightside Labs', 12);
    await log(tx, brightside, ids.maya, 'member.joined', 'maya@northwind.example', 9, { role: 'member' });
  });

  return true;
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
