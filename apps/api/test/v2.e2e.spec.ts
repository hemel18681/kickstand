import { createHmac } from 'node:crypto';
import { createServer, IncomingMessage, Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { csvCell } from '../src/audit/audit.service';
import { prorate } from '../src/billing/fake.provider';
import { totpAt } from '../src/common/totp';
import { DEMO_PEOPLE } from '../src/demo';
import { isPrivateAddress, WebhooksService } from '../src/developers/webhooks.service';
import { seedDemo } from '../src/scripts/seed';
import { startApp, TestApp, TestClient, tokenFrom } from './helpers';

const PASSWORD = 'correct horse 42';
const code = (secret: string) => totpAt(secret, Math.floor(Date.now() / 1000));

/** Signs up and verifies the email, so the account can invite and pay. */
async function verifiedOwner(t: TestApp, name: string, email: string) {
  const c = t.client();
  const { orgId, user } = await c.signUp(name, email);
  const token = tokenFrom(await t.lastLink(email, '/verify-email'));
  await c.post('/auth/verify-email', { token }).expect(200);
  return { c, orgId, userId: user.id as string };
}

/** Adds a member to a workspace through a real invitation. */
async function addMember(t: TestApp, owner: TestClient, orgId: string, name: string, email: string, role = 'member') {
  await owner.post(`/orgs/${orgId}/invitations`, { email, role }).expect(201);
  const token = (await t.lastLink(email, '/invite/')).split('/invite/')[1];
  const c = t.client();
  const res = await c.post('/auth/sign-up', { name, email, password: PASSWORD, inviteToken: token }).expect(201);
  return { c, userId: res.body.user.id as string };
}

async function upgrade(owner: TestClient, orgId: string, plan: 'pro' | 'business') {
  const checkout = await owner.post(`/orgs/${orgId}/billing/checkout`, { plan }).expect(201);
  const sessionId = new URL(checkout.body.url).searchParams.get('session')!;
  await owner.post('/billing/fake/complete', { sessionId }).expect(200);
}

describe('Kickstand version 2', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await startApp();
  });
  afterAll(async () => {
    await t.close();
  });

  it('tells the console which demo features are on', async () => {
    const res = await t.client().get('/config').expect(200);
    expect(res.body).toEqual({ inbox: 'off', billingProvider: 'fake', publicDemo: false, mailTransport: 'none' });
  });

  it('turns on two-step sign-in and accepts a code or a recovery code', async () => {
    const c = t.client();
    await c.signUp('Barbara Liskov', 'barbara@example.com');
    const { secret, otpauthUrl } = (await c.post('/auth/2fa/setup').expect(200)).body;
    expect(otpauthUrl).toMatch(/^otpauth:\/\/totp\/Kickstand:barbara%40example\.com\?secret=/);
    await c.post('/auth/2fa/enable', { code: '000000' === code(secret) ? '111111' : '000000' }).expect(400);
    const { recoveryCodes } = (await c.post('/auth/2fa/enable', { code: code(secret) }).expect(200)).body;
    expect(recoveryCodes).toHaveLength(10);
    expect((await c.get('/auth/me').expect(200)).body).toMatchObject({ user: { twoFactorEnabled: true }, recoveryCodesLeft: 10 });

    // The password alone no longer signs in: it returns a ticket for the code step.
    const first = await t.client().post('/auth/sign-in', { email: 'barbara@example.com', password: PASSWORD }).expect(200);
    expect(first.body).toEqual({ twoFactorRequired: true, ticket: expect.any(String) });
    expect(first.headers['set-cookie']).toBeUndefined();
    const browser = t.client();
    await browser.post('/auth/sign-in/2fa', { ticket: first.body.ticket, code: '12345x' }).expect(401);
    await browser.post('/auth/sign-in/2fa', { ticket: first.body.ticket, code: code(secret) }).expect(200);
    await browser.get('/auth/me').expect(200);

    // A recovery code works once.
    const second = (await t.client().post('/auth/sign-in', { email: 'barbara@example.com', password: PASSWORD }).expect(200)).body;
    await t.client().post('/auth/sign-in/2fa', { ticket: second.ticket, code: recoveryCodes[0].toLowerCase() }).expect(200);
    const third = (await t.client().post('/auth/sign-in', { email: 'barbara@example.com', password: PASSWORD }).expect(200)).body;
    await t.client().post('/auth/sign-in/2fa', { ticket: third.ticket, code: recoveryCodes[0] }).expect(401);
    expect((await c.get('/auth/me').expect(200)).body.recoveryCodesLeft).toBe(9);

    // Turning it off needs the password.
    await c.post('/auth/2fa/disable', { password: 'wrong one' }).expect(400);
    await c.post('/auth/2fa/disable', { password: PASSWORD }).expect(204);
    const plain = await t.client().post('/auth/sign-in', { email: 'barbara@example.com', password: PASSWORD }).expect(200);
    expect(plain.body.user.email).toBe('barbara@example.com');
  });

  it('lists signed-in devices and signs one out', async () => {
    const here = t.client();
    const there = t.client();
    await here.signUp('Frances Allen', 'frances@example.com');
    await there.post('/auth/sign-in', { email: 'frances@example.com', password: PASSWORD }).expect(200);
    const sessions = (await here.get('/auth/sessions').expect(200)).body as { id: string; current: boolean }[];
    expect(sessions).toHaveLength(2);
    expect(sessions.filter((s) => s.current)).toHaveLength(1);
    const other = sessions.find((s) => !s.current)!;
    await here.delete(`/auth/sessions/${other.id}`).expect(204);
    await there.get('/auth/me').expect(401);
    await here.get('/auth/me').expect(200);
    await here.delete(`/auth/sessions/${other.id}`).expect(404);
  });

  it('changes, cancels and resumes a plan, with invoices', async () => {
    const { c: owner, orgId } = await verifiedOwner(t, 'Shafi Goldwasser', 'shafi@example.com');
    await owner.post(`/orgs/${orgId}/billing/change-plan`, { plan: 'business' }).expect(409);
    await upgrade(owner, orgId, 'pro');

    const preview = (await owner.get(`/orgs/${orgId}/billing/preview?plan=business`).expect(200)).body;
    expect(preview).toMatchObject({ from: 'pro', to: 'business', fits: true, needsCheckout: false });
    expect(preview.dueNowCents).toBeGreaterThan(0);
    await owner.get(`/orgs/${orgId}/billing/preview?plan=gold`).expect(400);

    let summary = (await owner.post(`/orgs/${orgId}/billing/change-plan`, { plan: 'business' }).expect(200)).body;
    expect(summary).toMatchObject({ plan: { id: 'business' }, status: 'active', cancelAtPeriodEnd: false });
    expect(summary.paymentMethod).toMatchObject({ last4: '4242' });
    await owner.post(`/orgs/${orgId}/billing/change-plan`, { plan: 'business' }).expect(409);

    // Cancelling keeps the plan until the period ends; resuming undoes it.
    summary = (await owner.post(`/orgs/${orgId}/billing/cancel`).expect(200)).body;
    expect(summary).toMatchObject({ plan: { id: 'business' }, cancelAtPeriodEnd: true });
    expect(summary.currentPeriodEnd).toEqual(expect.any(String));
    summary = (await owner.post(`/orgs/${orgId}/billing/resume`).expect(200)).body;
    expect(summary.cancelAtPeriodEnd).toBe(false);
    await owner.post(`/orgs/${orgId}/billing/resume`).expect(400);
    // "Downgrade to Free" is the same as cancelling.
    summary = (await owner.post(`/orgs/${orgId}/billing/change-plan`, { plan: 'free' }).expect(200)).body;
    expect(summary.cancelAtPeriodEnd).toBe(true);

    const invoices = (await owner.get(`/orgs/${orgId}/billing/invoices`).expect(200)).body as { amount: number; status: string }[];
    expect(invoices.length).toBeGreaterThanOrEqual(2);
    expect(invoices.every((i) => i.status === 'paid')).toBe(true);

    const actions = ((await owner.get(`/orgs/${orgId}/audit-logs?group=billing`).expect(200)).body as { action: string }[]).map((e) => e.action);
    expect(actions).toEqual(expect.arrayContaining(['billing.plan_changed', 'billing.cancel_scheduled', 'billing.resumed']));
    expect(actions.every((a) => a.startsWith('billing.'))).toBe(true);

    // Ending in the demo portal drops to Free and clears the dates.
    await owner.post('/billing/fake/cancel', { orgId }).expect(200);
    summary = (await owner.get(`/orgs/${orgId}/billing`).expect(200)).body;
    expect(summary).toMatchObject({ plan: { id: 'free' }, currentPeriodEnd: null, cancelAtPeriodEnd: false });
  });

  it('refuses a smaller plan while too many seats are in use', async () => {
    const { c: owner, orgId } = await verifiedOwner(t, 'Leslie Lamport', 'leslie@example.com');
    await upgrade(owner, orgId, 'pro');
    for (let i = 0; i < 4; i++) await owner.post(`/orgs/${orgId}/invitations`, { email: `seat${i}@example.com` }).expect(201);
    // Five seats in use; Free allows 3.
    const preview = (await owner.get(`/orgs/${orgId}/billing/preview?plan=free`).expect(200)).body;
    expect(preview.fits).toBe(false);
  });

  it('keeps a getting-started checklist for owners and admins', async () => {
    const { c: owner, orgId } = await verifiedOwner(t, 'Mary Shaw', 'mary@example.com');
    let setup = (await owner.get(`/orgs/${orgId}`).expect(200)).body.setup;
    expect(setup).toMatchObject({ done: 1, total: 5, hidden: false, steps: { emailConfirmed: true, named: false } });

    await owner.patch(`/orgs/${orgId}`, { name: 'Shaw Systems' }).expect(200);
    const { c: member } = await addMember(t, owner, orgId, 'Helper', 'helper@example.com');
    await owner.post(`/orgs/${orgId}/setup`, { step: 'planReviewed' }).expect(204);
    setup = (await owner.get(`/orgs/${orgId}`).expect(200)).body.setup;
    expect(setup).toMatchObject({ done: 4, hidden: false });
    await owner.post(`/orgs/${orgId}/setup`, { step: 'activityViewed' }).expect(204);
    setup = (await owner.get(`/orgs/${orgId}`).expect(200)).body.setup;
    expect(setup).toMatchObject({ done: 5, hidden: true });

    await owner.post(`/orgs/${orgId}/setup`, { step: 'nonsense' }).expect(400);
    expect((await member.get(`/orgs/${orgId}`).expect(200)).body.setup).toBeNull();
    await member.post(`/orgs/${orgId}/setup`, { step: 'hidden' }).expect(403);
  });

  it('resends an invitation with a fresh link', async () => {
    const { c: owner, orgId } = await verifiedOwner(t, 'Adele Goldberg', 'adele@example.com');
    await owner.post(`/orgs/${orgId}/invitations`, { email: 'dan@example.com' }).expect(201);
    const oldToken = (await t.lastLink('dan@example.com', '/invite/')).split('/invite/')[1];
    const [invite] = (await owner.get(`/orgs/${orgId}/invitations`).expect(200)).body;
    const resent = (await owner.post(`/orgs/${orgId}/invitations/${invite.id}/resend`, { sendEmail: false }).expect(200)).body;
    const newToken = resent.url.split('/invite/')[1];
    expect(newToken).not.toEqual(oldToken);
    await t.client().get(`/invitations/${oldToken}`).expect(404);
    expect((await t.client().get(`/invitations/${newToken}`).expect(200)).body.status).toBe('pending');
    await owner.post(`/orgs/${orgId}/invitations/${invite.id}/resend`, {}).expect(200);
    expect(await t.lastLink('dan@example.com', '/invite/')).not.toContain(oldToken);
  });

  it('hands over ownership, then deletes the workspace only with its exact name', async () => {
    const { c: owner, orgId } = await verifiedOwner(t, 'Jean Sammet', 'jean@example.com');
    const { c: admin, userId: adminId } = await addMember(t, owner, orgId, 'John Backus', 'john@example.com', 'admin');
    await admin.post(`/orgs/${orgId}/transfer`, { userId: adminId }).expect(403);
    await owner.post(`/orgs/${orgId}/transfer`, { userId: adminId }).expect(204);
    const roles = ((await admin.get(`/orgs/${orgId}/members`).expect(200)).body as { email: string; role: string }[]).map((m) => `${m.role}:${m.email}`);
    expect(roles).toEqual(['owner:john@example.com', 'admin:jean@example.com']);

    const del = await admin.post(`/orgs/${orgId}/delete`, { confirmName: 'jean' }).expect(400);
    expect(del.body.fields.confirmName).toBeDefined();
    await owner.post(`/orgs/${orgId}/delete`, { confirmName: "Jean's workspace" }).expect(403);
    await admin.post(`/orgs/${orgId}/delete`, { confirmName: "Jean's workspace" }).expect(204);
    await owner.get(`/orgs/${orgId}`).expect(404);
  });

  it('deletes an account, unless it is the only owner of a shared workspace', async () => {
    const { c: owner, orgId } = await verifiedOwner(t, 'Edsger Dijkstra', 'edsger@example.com');
    const { c: member } = await addMember(t, owner, orgId, 'Tony Hoare', 'tony@example.com');
    await owner.post('/auth/delete-account', { password: 'nope' }).expect(400);
    expect((await owner.post('/auth/delete-account', { password: PASSWORD }).expect(409)).body.message).toMatch(/only owner/);

    // A member's own workspace (made at sign-up through the invite) is not created, so they just leave.
    await member.post('/auth/delete-account', { password: PASSWORD }).expect(204);
    await member.get('/auth/me').expect(401);
    await t.client().post('/auth/sign-in', { email: 'tony@example.com', password: PASSWORD }).expect(401);

    // Alone again, the owner can go, and the workspace goes too.
    await owner.post('/auth/delete-account', { password: PASSWORD }).expect(204);
    const [row] = await t.db.query('select count(*)::int as n from organizations where id = $1', [orgId]);
    expect(row).toEqual({ n: 0 });
  });

  it('filters, searches and exports the activity log', async () => {
    const { c: owner, orgId } = await verifiedOwner(t, 'Niklaus Wirth', 'niklaus@example.com');
    await owner.patch(`/orgs/${orgId}`, { name: '=Pascal Works' }).expect(200);
    await owner.post(`/orgs/${orgId}/invitations`, { email: 'oberon@example.com' }).expect(201);

    const people = (await owner.get(`/orgs/${orgId}/audit-logs?group=people`).expect(200)).body as { action: string; actor: { id: string } }[];
    expect(people.map((e) => e.action)).toEqual(['member.invited']);
    expect(people[0].actor.id).toEqual(expect.any(String));
    const found = (await owner.get(`/orgs/${orgId}/audit-logs?q=OBERON`).expect(200)).body;
    expect(found).toHaveLength(1);
    expect((await owner.get(`/orgs/${orgId}/audit-logs?q=%25`).expect(200)).body).toHaveLength(0);
    await owner.get(`/orgs/${orgId}/audit-logs?group=everything`).expect(400);

    const csv = await owner.get(`/orgs/${orgId}/audit-logs/export`).expect(200);
    expect(csv.headers['content-type']).toMatch(/text\/csv/);
    expect(csv.headers['content-disposition']).toMatch(/activity\.csv/);
    expect(csv.text.split(/\r?\n/)[0]).toBe('time,action,actor_name,actor_email,target,target_name,details');
    expect(csv.text).toContain('member.invited');
    // A name that looks like a formula is written so a spreadsheet won't run it.
    expect(csv.text).toContain("'=Pascal Works");
  });

  it('gives owners and admins API keys for a read-only API', async () => {
    const { c: owner, orgId } = await verifiedOwner(t, 'Guido Rossum', 'guido@example.com');
    const { c: member } = await addMember(t, owner, orgId, 'Tim Peters', 'tim@example.com');
    await member.get(`/orgs/${orgId}/api-keys`).expect(403);
    await owner.post(`/orgs/${orgId}/api-keys`, { name: '' }).expect(400);

    const created = (await owner.post(`/orgs/${orgId}/api-keys`, { name: 'Reporting' }).expect(201)).body;
    expect(created.key).toMatch(/^ks_test_/);
    const listed = (await owner.get(`/orgs/${orgId}/api-keys`).expect(200)).body;
    expect(listed).toEqual([expect.objectContaining({ name: 'Reporting', hint: `ks_test_••••${created.key.slice(-4)}`, createdBy: 'Guido Rossum' })]);
    expect(JSON.stringify(listed)).not.toContain(created.key);

    const api = t.client();
    await api.get('/v1/workspace').expect(401);
    await api.get('/v1/workspace').set('Authorization', 'Bearer ks_test_not-a-real-key-at-all').expect(401);
    const ws = await api.get('/v1/workspace').set('Authorization', `Bearer ${created.key}`).expect(200);
    expect(ws.body).toMatchObject({ id: orgId, name: "Guido's workspace", plan: 'free' });
    const members = await api.get('/v1/members').set('Authorization', `Bearer ${created.key}`).expect(200);
    expect(members.body.items.map((m: { email: string }) => m.email)).toEqual(['guido@example.com', 'tim@example.com']);
    // A key reaches only its own workspace's API, not the session routes.
    await api.get(`/orgs/${orgId}`).set('Authorization', `Bearer ${created.key}`).expect(401);

    await owner.delete(`/orgs/${orgId}/api-keys/${created.id}`).expect(204);
    await api.get('/v1/workspace').set('Authorization', `Bearer ${created.key}`).expect(401);
    expect((await owner.get(`/orgs/${orgId}/api-keys`).expect(200)).body).toEqual([]);
    const actions = ((await owner.get(`/orgs/${orgId}/audit-logs?group=developers`).expect(200)).body as { action: string }[]).map((e) => e.action);
    expect(actions).toEqual(['apikey.revoked', 'apikey.created']);
  });

  describe('webhooks', () => {
    let server: Server;
    let url: string;
    const received: { headers: IncomingMessage['headers']; body: string }[] = [];
    let answer = 200;

    beforeAll(async () => {
      server = createServer((req, res) => {
        let body = '';
        req.on('data', (chunk) => (body += chunk));
        req.on('end', () => {
          received.push({ headers: req.headers, body });
          res.statusCode = answer;
          res.end('ok');
        });
      });
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
      url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/hooks`;
    });
    afterAll(async () => {
      await new Promise((resolve) => server.close(resolve));
    });

    it('sends signed events for changes, after they are saved', async () => {
      const { c: owner, orgId } = await verifiedOwner(t, 'Margaret Hamilton', 'margaret@example.com');
      await owner.post(`/orgs/${orgId}/webhooks`, { url: 'not a url', events: [] }).expect(400);
      await owner.post(`/orgs/${orgId}/webhooks`, { url, events: ['made.up'] }).expect(400);
      const hook = (await owner.post(`/orgs/${orgId}/webhooks`, { url, events: ['org.renamed'] }).expect(201)).body;
      expect(hook.secret).toMatch(/^whsec_/);

      // A test event, on demand.
      const test = (await owner.post(`/orgs/${orgId}/webhooks/${hook.id}/test`).expect(200)).body;
      expect(test).toMatchObject({ ok: true, statusCode: 200 });
      expect(JSON.parse(received.at(-1)!.body).type).toBe('ping');

      // Only the events asked for are sent.
      received.length = 0;
      await owner.patch(`/orgs/${orgId}`, { name: 'Apollo Guidance' }).expect(200);
      await owner.post(`/orgs/${orgId}/invitations`, { email: 'buzz@example.com' }).expect(201);
      const hooks = t.app.get(WebhooksService);
      await hooks.deliverPending();
      expect(received).toHaveLength(1);
      const { headers, body } = received[0];
      const event = JSON.parse(body);
      expect(event).toMatchObject({ type: 'org.renamed', workspace: { id: orgId, name: 'Apollo Guidance' } });
      const [, t1, v1] = /^t=(\d+),v1=([0-9a-f]+)$/.exec(String(headers['kickstand-signature']))!;
      expect(v1).toBe(createHmac('sha256', hook.secret).update(`${t1}.${body}`).digest('hex'));

      // Each change is offered once.
      await hooks.deliverPending();
      expect(received).toHaveLength(1);

      // A failing endpoint is recorded, not retried forever.
      answer = 500;
      await owner.patch(`/orgs/${orgId}/webhooks/${hook.id}`, { url, events: [] }).expect(204);
      await owner.patch(`/orgs/${orgId}`, { name: 'Apollo 11' }).expect(200);
      await hooks.deliverPending();
      answer = 200;
      const listed = (await owner.get(`/orgs/${orgId}/webhooks`).expect(200)).body;
      expect(listed.events).toContain('member.invited');
      const deliveries = listed.items[0].deliveries as { event: string; ok: boolean; statusCode: number }[];
      expect(deliveries[0]).toMatchObject({ ok: false, statusCode: 500 });
      expect(deliveries.some((d) => d.event === 'org.renamed' && d.ok)).toBe(true);

      await owner.delete(`/orgs/${orgId}/webhooks/${hook.id}`).expect(204);
      expect((await owner.get(`/orgs/${orgId}/webhooks`).expect(200)).body.items).toEqual([]);
    });
  });

  it('opens one workspace and one person in the admin panel', async () => {
    const founder = t.client();
    await founder.signUp('The Founder', 'founder@kickstand.test');
    const { c: owner, orgId, userId } = await verifiedOwner(t, 'Ken Thompson', 'ken@example.com');
    await owner.get(`/admin/orgs/${orgId}`).expect(403);
    const org = (await founder.get(`/admin/orgs/${orgId}`).expect(200)).body;
    expect(org).toMatchObject({ id: orgId, plan: 'free', suspended: false, members: [expect.objectContaining({ email: 'ken@example.com' })] });
    const person = (await founder.get(`/admin/users/${userId}`).expect(200)).body;
    expect(person).toMatchObject({ email: 'ken@example.com', verified: true, twoFactor: false, workspaces: [expect.objectContaining({ id: orgId, role: 'owner' })] });
    expect(JSON.stringify(person)).not.toMatch(/password|totp/i);
    await founder.get('/admin/users/00000000-0000-4000-8000-000000000000').expect(404);
    const page2 = (await founder.get('/admin/users?page=2').expect(200)).body;
    expect(page2).toMatchObject({ page: 2, pageSize: 25 });
  });

  it('keeps the profile photo small and of an image type', async () => {
    const c = t.client();
    await c.signUp('Grace Photo', 'photo@example.com');
    const png = `data:image/png;base64,${Buffer.from('fake image bytes').toString('base64')}`;
    expect((await c.patch('/auth/me', { avatarUrl: png }).expect(200)).body.user.avatarUrl).toBe(png);
    await c.patch('/auth/me', { avatarUrl: 'javascript:alert(1)' }).expect(400);
    await c.patch('/auth/me', { avatarUrl: `data:image/png;base64,${'A'.repeat(95_000)}` }).expect(400);
    expect((await c.patch('/auth/me', { avatarUrl: null }).expect(200)).body.user.avatarUrl).toBeNull();
  });

  it('has no demo sign-in outside the hosted demo', async () => {
    await t.client().post('/auth/demo-sign-in', { email: DEMO_PEOPLE[0].email }).expect(404);
  });
});

describe('hosted demo', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await startApp({ PUBLIC_DEMO: 'true', DEMO_INBOX: 'true' });
    await seedDemo(t.db);
  });
  afterAll(async () => {
    await t.close();
  });

  it('signs in as a demo person with one click, and no one else', async () => {
    expect((await t.client().get('/config').expect(200)).body).toMatchObject({ publicDemo: true, inbox: 'demo' });
    const c = t.client();
    const res = await c.post('/auth/demo-sign-in', { email: 'maya@northwind.example' }).expect(200);
    // Maya owns Northwind and is also a member of Brightside, so the demo shows the workspace switcher.
    expect(res.body.workspaces).toEqual([
      expect.objectContaining({ name: 'Northwind Studio', role: 'owner', plan: 'pro' }),
      expect.objectContaining({ name: 'Brightside Labs', role: 'member', plan: 'free' }),
    ]);
    await t.client().post('/auth/demo-sign-in', { email: 'someone@example.com' }).expect(404);
  });

  it('seeds a paid plan with an invoice, so billing works from the start', async () => {
    const c = t.client();
    const me = (await c.post('/auth/demo-sign-in', { email: 'maya@northwind.example' }).expect(200)).body;
    const orgId = me.workspaces[0].id;
    const summary = (await c.get(`/orgs/${orgId}/billing`).expect(200)).body;
    expect(summary).toMatchObject({ plan: { id: 'pro' }, status: 'active', hasSubscription: true });
    expect((await c.get(`/orgs/${orgId}/billing/invoices`).expect(200)).body).toHaveLength(1);
    expect((await c.get(`/orgs/${orgId}`).expect(200)).body.setup.hidden).toBe(true);
  });
});

describe('small helpers', () => {
  it('prorates a plan change over the rest of the period', () => {
    const now = Date.UTC(2026, 0, 1);
    const half = new Date(now + 15 * 24 * 60 * 60 * 1000);
    expect(prorate('pro', 'business', half, now)).toBeGreaterThan(0);
    expect(prorate('business', 'pro', half, now)).toBeLessThan(0);
    expect(prorate('pro', 'business', null, now)).toBe(0);
    expect(prorate('pro', 'business', new Date(now - 1000), now)).toBe(0);
  });

  it('keeps webhooks away from private networks', () => {
    for (const a of ['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.10', '169.254.169.254', '::1', 'fd00::1', '::ffff:10.0.0.1', '0.0.0.0']) {
      expect(isPrivateAddress(a)).toBe(true);
    }
    for (const a of ['8.8.8.8', '172.32.0.1', '2606:4700::1111']) expect(isPrivateAddress(a)).toBe(false);
  });

  it('writes CSV cells that spreadsheets read as text', () => {
    expect(csvCell('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(csvCell('-1+2')).toBe("'-1+2");
    expect(csvCell('a "quote", here')).toBe('"a ""quote"", here"');
    expect(csvCell(null)).toBe('');
  });
});
