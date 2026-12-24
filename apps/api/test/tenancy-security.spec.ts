import request from 'supertest';
import { APP_URL, startApp, TestApp, tokenFrom } from './helpers';

describe('Workspace isolation', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await startApp({ DEMO_INBOX: 'true' });
  });
  afterAll(async () => {
    await t.close();
  });

  it("never shows one workspace's data to another workspace's people", async () => {
    const a = t.client();
    const b = t.client();
    const { orgId: orgA } = await a.signUp('Owner A', 'a@example.com');
    const { orgId: orgB } = await b.signUp('Owner B', 'b@example.com');
    await b.post('/auth/verify-email', { token: tokenFrom(await t.lastLink('b@example.com', '/verify-email')) }).expect(200);

    // Another workspace looks like it doesn't exist (404, not 403), on every route.
    for (const path of [`/orgs/${orgA}`, `/orgs/${orgA}/members`, `/orgs/${orgA}/invitations`, `/orgs/${orgA}/audit-logs`, `/orgs/${orgA}/billing`]) {
      await b.get(path).expect(404);
    }
    await b.patch(`/orgs/${orgA}`, { name: 'Taken over' }).expect(404);
    await b.post(`/orgs/${orgA}/billing/checkout`, { plan: 'pro' }).expect(404);
    await b.get('/orgs/not-a-uuid').expect(404);
    expect((await b.get('/orgs').expect(200)).body.map((o: { id: string }) => o.id)).toEqual([orgB]);

    // Member ids from another workspace can't be used through your own.
    const aMembers = (await a.get(`/orgs/${orgA}/members`).expect(200)).body;
    await b.patch(`/orgs/${orgB}/members/${aMembers[0].userId}`, { role: 'member' }).expect(404);
    await b.delete(`/orgs/${orgB}/members/${aMembers[0].userId}`).expect(404);

    // A second workspace for the same person is separate too.
    const created = await a.post('/orgs', { name: 'Side project' }).expect(201);
    expect(created.body).toMatchObject({ name: 'Side project', role: 'owner' });
    await b.get(`/orgs/${created.body.id}`).expect(404);
  });

  it('shows a Free workspace 30 days of its audit log and a paid one all of it', async () => {
    const a = t.client();
    const { orgId } = await a.signUp('Log Owner', 'log@example.com');
    await t.db.query(
      `insert into audit_logs (org_id, action, target, metadata, created_at) values ($1, 'org.renamed', 'old', '{}', now() - interval '45 days')`,
      [orgId],
    );
    const actions = async () => ((await a.get(`/orgs/${orgId}/audit-logs`).expect(200)).body as { target: string | null }[]).map((e) => e.target);
    expect(await actions()).not.toContain('old');
    await t.db.query(`update organizations set plan = 'pro' where id = $1`, [orgId]);
    expect(await actions()).toContain('old');
  });

  it('keeps the demo inbox to your own mail and the invitations you sent', async () => {
    const host = t.client();
    await host.signUp('Inbox Host', 'host@example.com');
    const stranger = t.client();
    await stranger.signUp('Stranger', 'stranger@example.com');

    const mine = (await host.get('/dev/inbox').expect(200)).body as { to: string; subject: string }[];
    expect(mine.length).toBeGreaterThan(0);
    expect(mine.every((m) => m.to === 'host@example.com')).toBe(true);
    await t.client().get('/dev/inbox').expect(401);

    // Reset links never show, even for your own address.
    await t.client().post('/auth/forgot-password', { email: 'host@example.com' }).expect(202);
    expect(((await host.get('/dev/inbox').expect(200)).body as { subject: string }[]).some((m) => /reset/i.test(m.subject))).toBe(false);
    expect(((await stranger.get('/dev/inbox').expect(200)).body as { to: string }[]).every((m) => m.to === 'stranger@example.com')).toBe(true);
  });

  it('turns the demo inbox off unless asked', async () => {
    const off = await startApp();
    const c = off.client();
    await c.signUp('No Inbox', 'noinbox@example.com');
    await c.get('/dev/inbox').expect(404);
    await off.close();
  });
});

describe('Request safety', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await startApp({ AUTH_RATE_LIMIT_PER_MINUTE: '3' });
  });
  afterAll(async () => {
    await t.close();
  });

  const server = () => request(t.app.getHttpServer());

  it('refuses form posts and other sites (CSRF)', async () => {
    await server()
      .post('/api/auth/sign-in')
      .set('Origin', APP_URL)
      .type('form')
      .send('email=a@example.com&password=x')
      .expect(415);
    await server()
      .post('/api/auth/sign-in')
      .set('Origin', 'https://evil.example')
      .set('Content-Type', 'application/json')
      .send({ email: 'a@example.com', password: 'whatever 123' })
      .expect(403);
    // GETs need neither.
    await server().get('/api/health').expect(200);
  });

  it('sets a hardened session cookie and protects private routes', async () => {
    await server().get('/api/auth/me').expect(401);
    const res = await t.client().post('/auth/sign-up', { name: 'Cookie Check', email: 'cookie@example.com', password: 'correct horse 42' }).expect(201);
    const cookie = res.headers['set-cookie'][0] as string;
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
    expect(cookie).toMatch(/Path=\//);
    expect(cookie).not.toMatch(/Secure/); // off in tests; on by default when NODE_ENV=production
    // The stored value is a hash: the raw token appears nowhere in the database.
    const raw = decodeURIComponent(cookie.split(';')[0].split('=')[1]);
    const rows = await t.db.query<{ n: number }>('select count(*)::int as n from sessions where token_hash = $1', [raw]);
    expect(rows[0].n).toBe(0);
  });

  it('rate-limits sign-in attempts', async () => {
    const c = t.client();
    const codes: number[] = [];
    for (let i = 0; i < 5; i++) {
      codes.push((await c.post('/auth/sign-in', { email: 'cookie@example.com', password: `wrong guess ${i}` })).status);
    }
    expect(codes.slice(0, 3)).toEqual([401, 401, 401]);
    expect(codes.slice(3)).toEqual([429, 429]);
  });

  it('rejects bodies over 100 KB', async () => {
    await t.client().post('/auth/sign-in', { email: 'x@example.com', password: 'p'.repeat(150_000) }).expect(413);
  });

  it('verifies from another device, once, and only with the real link', async () => {
    const laptop = t.client();
    await laptop.signUp('Link Owner', 'owner-link@example.com');
    const token = tokenFrom(await t.lastLink('owner-link@example.com', '/verify-email'));
    const phone = t.client(); // the link is opened where the email is read, with no session
    await phone.post('/auth/verify-email', { token: token.slice(0, -2) + 'xx' }).expect(400);
    expect((await phone.post('/auth/verify-email', { token }).expect(200)).body).toEqual({ alreadyVerified: false });
    expect((await laptop.get('/auth/me').expect(200)).body.user.emailVerified).toBe(true);
    // Opening the same link again (a second click, a mail scanner) says it's confirmed, not that it failed.
    expect((await phone.post('/auth/verify-email', { token }).expect(200)).body).toEqual({ alreadyVerified: true });
    // Asking for a new link once confirmed sends nothing and says so.
    expect((await laptop.post('/auth/resend-verification').expect(200)).body).toEqual({ alreadyVerified: true });
  });

  it('still refuses a used link while the email is not confirmed', async () => {
    const owner = t.client();
    await owner.signUp('Old Link', 'old-link@example.com');
    const first = tokenFrom(await t.lastLink('old-link@example.com', '/verify-email'));
    // A new link replaces the first one; the first no longer works, and nothing is confirmed by it.
    expect((await owner.post('/auth/resend-verification').expect(200)).body).toEqual({ alreadyVerified: false });
    await t.client().post('/auth/verify-email', { token: first }).expect(400);
    expect((await owner.get('/auth/me').expect(200)).body.user.emailVerified).toBe(false);
    const second = tokenFrom(await t.lastLink('old-link@example.com', '/verify-email'));
    expect((await t.client().post('/auth/verify-email', { token: second }).expect(200)).body).toEqual({ alreadyVerified: false });
    // Now confirmed, the old replaced link reads as confirmed too.
    expect((await t.client().post('/auth/verify-email', { token: first }).expect(200)).body).toEqual({ alreadyVerified: true });
  });
});
