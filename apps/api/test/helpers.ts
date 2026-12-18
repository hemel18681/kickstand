import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Client } from 'pg';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { BILLING_PROVIDER, BillingProvider } from '../src/billing/billing.provider';
import { loadConfig } from '../src/config';
import { DB, Db } from '../src/db/db';
import { configureApp } from '../src/setup';

export const APP_URL = 'http://localhost:3000';

/**
 * Starts a real app on an empty database: PGlite in memory by default, or a fresh
 * database on the Postgres server in TEST_DATABASE_URL (created here, dropped after).
 */
export async function startApp(env: Record<string, string> = {}, opts: { billing?: BillingProvider } = {}) {
  const server = process.env.TEST_DATABASE_URL;
  let dropDatabase: (() => Promise<void>) | undefined;
  let databaseUrl: string | undefined;
  if (server) {
    const name = `ks_test_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
    const admin = new Client({ connectionString: server });
    await admin.connect();
    await admin.query(`create database ${name}`);
    await admin.end();
    const url = new URL(server);
    url.pathname = `/${name}`;
    databaseUrl = url.toString();
    dropDatabase = async () => {
      const c = new Client({ connectionString: server });
      await c.connect();
      await c.query(`drop database if exists ${name} with (force)`);
      await c.end();
    };
  }

  const config = loadConfig({
    NODE_ENV: 'test',
    APP_URL,
    MAIL_TRANSPORT: 'none',
    RATE_LIMIT_PER_MINUTE: '10000',
    AUTH_RATE_LIMIT_PER_MINUTE: '10000',
    ADMIN_EMAILS: 'founder@kickstand.test',
    ...(databaseUrl ? { DATABASE_URL: databaseUrl } : {}),
    ...env,
  });
  let builder = Test.createTestingModule({ imports: [AppModule.forRoot(config)] });
  if (opts.billing) builder = builder.overrideProvider(BILLING_PROVIDER).useValue(opts.billing);
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication({ rawBody: true, logger: false });
  configureApp(app, config);
  await app.init();

  const db = app.get<Db>(DB);
  return {
    app,
    db,
    config,
    /** A browser-like client: keeps its cookie and sends JSON, as the console does. */
    client: () => new TestClient(app),
    /** The most recent link emailed to `to` whose path starts with `path`. */
    async lastLink(to: string, path: string): Promise<string> {
      const rows = await db.query<{ text_body: string }>(
        'select text_body from outbox_emails where lower(to_email) = lower($1) order by created_at desc',
        [to],
      );
      for (const r of rows) {
        const m = r.text_body.match(new RegExp(`${APP_URL}${path}[^\\s]+`));
        if (m) return m[0];
      }
      throw new Error(`No ${path} link emailed to ${to}`);
    },
    async close() {
      await app.close();
      if (dropDatabase) await dropDatabase();
    },
  };
}

export type TestApp = Awaited<ReturnType<typeof startApp>>;

export class TestClient {
  private readonly agent: ReturnType<typeof request.agent>;

  constructor(app: INestApplication) {
    this.agent = request.agent(app.getHttpServer());
  }

  get(path: string) {
    return this.agent.get(`/api${path}`);
  }
  post(path: string, body: object = {}) {
    return this.agent.post(`/api${path}`).set('Content-Type', 'application/json').set('Origin', APP_URL).send(body);
  }
  patch(path: string, body: object = {}) {
    return this.agent.patch(`/api${path}`).set('Content-Type', 'application/json').set('Origin', APP_URL).send(body);
  }
  delete(path: string) {
    return this.agent.delete(`/api${path}`).set('Content-Type', 'application/json').set('Origin', APP_URL);
  }

  /** Signs up and returns the account plus its first workspace id. */
  async signUp(name: string, email: string, extra: object = {}) {
    const res = await this.post('/auth/sign-up', { name, email, password: 'correct horse 42', ...extra }).expect(201);
    return { user: res.body.user, orgId: res.body.workspaces[0]?.id as string };
  }
}

export const tokenFrom = (link: string) => new URL(link).searchParams.get('token') ?? link.split('/').pop()!;
