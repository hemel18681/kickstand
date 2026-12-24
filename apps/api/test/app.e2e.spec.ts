import { startApp, TestApp, tokenFrom } from './helpers';

/**
 * The whole product story in one run, against a real Postgres (PGlite) and the
 * offline billing provider: sign up, verify, invite, join, roles, seats, upgrade,
 * audit log, admin panel.
 */
describe('Kickstand end to end', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await startApp();
  });
  afterAll(async () => {
    await t.close();
  });

  it('reports health with the database it uses', async () => {
    const res = await t.client().get('/health').expect(200);
    expect(res.body.ok).toBe(true);
  });

  it('runs the owner, admin and member story', async () => {
    const owner = t.client();

    // Sign up: a session cookie and a first workspace, email not yet verified.
    const signUp = await owner.post('/auth/sign-up', { name: 'Ada Lovelace', email: 'Ada@Example.com', password: 'correct horse 42' }).expect(201);
    const cookie = signUp.headers['set-cookie'][0] as string;
    expect(cookie).toMatch(/ks_session=/);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
    expect(signUp.body.user).toMatchObject({ email: 'ada@example.com', emailVerified: false });
    expect(signUp.body.workspaces).toEqual([expect.objectContaining({ name: "Ada's workspace", role: 'owner', plan: 'free' })]);
    const orgId = signUp.body.workspaces[0].id as string;

    // Same email again is refused, whatever the case.
    await t.client().post('/auth/sign-up', { name: 'Imposter', email: 'ADA@example.com', password: 'another pass 1' }).expect(409);

    // Unverified owners can't invite yet.
    await owner.post(`/orgs/${orgId}/invitations`, { email: 'grace@example.com', role: 'admin' }).expect(403);

    // Verify through the emailed link; opening it again reads as confirmed, not as an error.
    const verifyToken = tokenFrom(await t.lastLink('ada@example.com', '/verify-email'));
    await owner.post('/auth/verify-email', { token: verifyToken }).expect(200);
    expect((await owner.post('/auth/verify-email', { token: verifyToken }).expect(200)).body).toEqual({ alreadyVerified: true });
    expect((await owner.get('/auth/me').expect(200)).body.user.emailVerified).toBe(true);

    // Rename the workspace.
    await owner.patch(`/orgs/${orgId}`, { name: 'Analytical Engines' }).expect(200);

    // Invite an admin; she accepts by signing up through the link, which also verifies her.
    await owner.post(`/orgs/${orgId}/invitations`, { email: 'grace@example.com', role: 'admin' }).expect(201);
    const graceLink = await t.lastLink('grace@example.com', '/invite/');
    const graceToken = graceLink.split('/invite/')[1];
    const preview = await t.client().get(`/invitations/${graceToken}`).expect(200);
    expect(preview.body).toMatchObject({ orgName: 'Analytical Engines', role: 'admin', invitedBy: 'Ada Lovelace', status: 'pending' });

    const grace = t.client();
    const graceSignUp = await grace
      .post('/auth/sign-up', { name: 'Grace Hopper', email: 'grace@example.com', password: 'correct horse 42', inviteToken: graceToken })
      .expect(201);
    expect(graceSignUp.body.user.emailVerified).toBe(true);
    expect(graceSignUp.body.workspaces).toEqual([expect.objectContaining({ id: orgId, role: 'admin' })]);
    expect((await t.client().get(`/invitations/${graceToken}`).expect(200)).body.status).toBe('accepted');

    // Admin invites a member, who signs up on their own first and then accepts.
    await grace.post(`/orgs/${orgId}/invitations`, { email: 'alan@example.com' }).expect(201);
    const alan = t.client();
    await alan.signUp('Alan Turing', 'alan@example.com');
    const alanToken = (await t.lastLink('alan@example.com', '/invite/')).split('/invite/')[1];
    // Someone signed in with another email can't use Alan's invitation.
    await owner.post(`/invitations/${alanToken}/accept`).expect(403);
    const accepted = await alan.post(`/invitations/${alanToken}/accept`).expect(200);
    expect(accepted.body).toMatchObject({ orgId, role: 'member' });

    // Admins can't invite owners; members can't invite at all.
    await grace.post(`/orgs/${orgId}/invitations`, { email: 'x@example.com', role: 'owner' }).expect(403);
    await alan.post(`/orgs/${orgId}/invitations`, { email: 'y@example.com' }).expect(403);

    const members = (await alan.get(`/orgs/${orgId}/members`).expect(200)).body;
    expect(members.map((m: { email: string; role: string }) => `${m.role}:${m.email}`)).toEqual([
      'owner:ada@example.com',
      'admin:grace@example.com',
      'member:alan@example.com',
    ]);
    const alanId = members[2].userId as string;
    const graceId = members[1].userId as string;
    const adaId = members[0].userId as string;

    // Free plan has 3 seats: all taken, so a fourth invite asks for an upgrade.
    const full = await owner.post(`/orgs/${orgId}/invitations`, { email: 'barbara@example.com' }).expect(402);
    expect(full.body.message).toMatch(/3 seats/);

    // Upgrade with the offline checkout. Members can't start checkout.
    await alan.post(`/orgs/${orgId}/billing/checkout`, { plan: 'pro' }).expect(403);
    const checkout = await owner.post(`/orgs/${orgId}/billing/checkout`, { plan: 'pro' }).expect(201);
    const sessionId = new URL(checkout.body.url).searchParams.get('session')!;
    // Only an owner of that workspace can "pay"; a failed attempt leaves the session usable.
    await alan.post('/billing/fake/complete', { sessionId }).expect(404);
    await owner.post('/billing/fake/complete', { sessionId }).expect(200);
    await owner.post('/billing/fake/complete', { sessionId }).expect(404);
    const summary = (await owner.get(`/orgs/${orgId}/billing`).expect(200)).body;
    expect(summary).toMatchObject({ plan: { id: 'pro' }, status: 'active', seats: { used: 3, limit: 10 }, hasBillingAccount: true });
    await owner.post(`/orgs/${orgId}/invitations`, { email: 'barbara@example.com' }).expect(201);
    // A second checkout is refused: plan changes go through "Change plan".
    expect((await owner.post(`/orgs/${orgId}/billing/checkout`, { plan: 'business' }).expect(409)).body.message).toMatch(/Change plan/);
    expect((await owner.post(`/orgs/${orgId}/billing/portal`).expect(200)).body.url).toMatch(/fake-portal/);

    // Roles: only owners change them, and the last owner can't step down.
    await grace.patch(`/orgs/${orgId}/members/${alanId}`, { role: 'admin' }).expect(403);
    await owner.patch(`/orgs/${orgId}/members/${adaId}`, { role: 'member' }).expect(409);
    await owner.delete(`/orgs/${orgId}/members/${adaId}`).expect(409);
    await owner.patch(`/orgs/${orgId}/members/${graceId}`, { role: 'owner' }).expect(204);
    await owner.patch(`/orgs/${orgId}/members/${adaId}`, { role: 'admin' }).expect(204);

    // Removal rules: Ada (now admin) can't remove Grace (owner); Grace removes Alan; Ada leaves.
    await owner.delete(`/orgs/${orgId}/members/${graceId}`).expect(403);
    await grace.delete(`/orgs/${orgId}/members/${alanId}`).expect(204);
    await alan.get(`/orgs/${orgId}`).expect(404);
    await owner.delete(`/orgs/${orgId}/members/${adaId}`).expect(204);
    expect((await owner.get('/auth/me').expect(200)).body.workspaces.map((w: { id: string }) => w.id)).not.toContain(orgId);

    // Pending invitations can be listed and revoked.
    const pending = (await grace.get(`/orgs/${orgId}/invitations`).expect(200)).body;
    expect(pending).toEqual([expect.objectContaining({ email: 'barbara@example.com', role: 'member', expired: false })]);
    await grace.delete(`/orgs/${orgId}/invitations/${pending[0].id}`).expect(204);
    expect((await grace.get(`/orgs/${orgId}/invitations`).expect(200)).body).toEqual([]);

    // Everything above is in the audit log, newest first.
    const log = (await grace.get(`/orgs/${orgId}/audit-logs?limit=100`).expect(200)).body as { action: string }[];
    const actions = log.map((e) => e.action).reverse();
    expect(actions).toEqual(
      expect.arrayContaining([
        'org.created',
        'org.renamed',
        'member.invited',
        'member.joined',
        'billing.checkout_started',
        'billing.plan_changed',
        'member.role_changed',
        'member.removed',
        'member.left',
        'invitation.revoked',
      ]),
    );
    expect(actions.indexOf('org.created')).toBeLessThan(actions.indexOf('billing.plan_changed'));

    // Cancelling in the portal drops the plan back to Free through the same webhook path.
    await grace.post('/billing/fake/cancel', { orgId }).expect(200);
    expect((await grace.get(`/orgs/${orgId}/billing`).expect(200)).body).toMatchObject({ plan: { id: 'free' }, status: 'canceled' });
    await grace.post('/billing/fake/cancel', { orgId }).expect(400);
    // With the fake provider the public webhook takes nothing from outside.
    await t.client().post('/billing/webhook', { id: 'evt_x', type: 'checkout.session.completed', orgId }).expect(400);
  });

  it('resets a password once and signs out every other session', async () => {
    const browserA = t.client();
    const browserB = t.client();
    await browserA.signUp('Katherine Johnson', 'katherine@example.com');
    await browserB.post('/auth/sign-in', { email: 'katherine@example.com', password: 'correct horse 42' }).expect(200);

    const forgot = await t.client().post('/auth/forgot-password', { email: 'katherine@example.com' }).expect(202);
    // Unknown emails get exactly the same answer.
    const unknown = await t.client().post('/auth/forgot-password', { email: 'nobody@example.com' }).expect(202);
    expect(unknown.body).toEqual(forgot.body);

    const token = tokenFrom(await t.lastLink('katherine@example.com', '/reset-password'));
    const browserC = t.client();
    await browserC.post('/auth/reset-password', { token, password: 'a brand new pass 7' }).expect(200);
    await browserC.post('/auth/reset-password', { token, password: 'another new pass 8' }).expect(400);

    await browserA.get('/auth/me').expect(401);
    await browserB.get('/auth/me').expect(401);
    await browserC.get('/auth/me').expect(200);
    await t.client().post('/auth/sign-in', { email: 'katherine@example.com', password: 'correct horse 42' }).expect(401);
    await t.client().post('/auth/sign-in', { email: 'KATHERINE@example.com', password: 'a brand new pass 7' }).expect(200);
  });

  it('gives the same sign-in error for an unknown email and a wrong password', async () => {
    const a = await t.client().post('/auth/sign-in', { email: 'ghost@example.com', password: 'whatever 123' }).expect(401);
    const b = await t.client().post('/auth/sign-in', { email: 'ada@example.com', password: 'wrong password' }).expect(401);
    expect(a.body.message).toEqual(b.body.message);
  });

  it('asks for a missing password in plain words', async () => {
    for (const password of ['', undefined, 42]) {
      const res = await t.client().post('/auth/sign-in', { email: 'ada@example.com', password }).expect(400);
      expect(res.body.fields.password).toBe('Enter your password');
    }
  });

  it('signs out, and signs out everywhere', async () => {
    const one = t.client();
    const two = t.client();
    await one.signUp('Hedy Lamarr', 'hedy@example.com');
    await two.post('/auth/sign-in', { email: 'hedy@example.com', password: 'correct horse 42' }).expect(200);
    await one.post('/auth/sign-out').expect(204);
    await one.get('/auth/me').expect(401);
    await two.get('/auth/me').expect(200);
    await two.post('/auth/sign-out-everywhere').expect(204);
    await two.get('/auth/me').expect(401);
  });

  it('changes a password and keeps only the current session', async () => {
    const here = t.client();
    const there = t.client();
    await here.signUp('Radia Perlman', 'radia@example.com');
    await there.post('/auth/sign-in', { email: 'radia@example.com', password: 'correct horse 42' }).expect(200);
    await here.post('/auth/change-password', { currentPassword: 'nope', newPassword: 'spanning tree 99' }).expect(400);
    await here.post('/auth/change-password', { currentPassword: 'correct horse 42', newPassword: 'spanning tree 99' }).expect(204);
    await here.get('/auth/me').expect(200);
    await there.get('/auth/me').expect(401);
  });

  it('opens the admin panel only to platform admins', async () => {
    const founder = t.client();
    await founder.signUp('The Founder', 'founder@kickstand.test');
    const someone = t.client();
    await someone.signUp('Someone Else', 'someone@example.com');
    await someone.get('/admin/stats').expect(403);

    const stats = (await founder.get('/admin/stats').expect(200)).body;
    expect(stats.users).toBeGreaterThanOrEqual(8);
    expect(stats.plans.free).toBeGreaterThanOrEqual(1);
    const orgs = (await founder.get('/admin/orgs?q=someone').expect(200)).body;
    expect(orgs).toMatchObject({ total: 1, page: 1, pageSize: 25 });
    expect(orgs.items).toEqual([expect.objectContaining({ name: "Someone's workspace", ownerEmail: 'someone@example.com', members: 1 })]);
    const users = (await founder.get('/admin/users?q=founder').expect(200)).body;
    expect(users.items).toEqual([expect.objectContaining({ email: 'founder@kickstand.test', platformAdmin: true })]);

    // Suspending needs a reason, which members then see; it blocks changes but still lets them read.
    const target = orgs.items[0].id as string;
    await founder.post(`/admin/orgs/${target}/suspend`).expect(400);
    await founder.post(`/admin/orgs/${target}/suspend`, { reason: 'Unpaid invoice from March' }).expect(204);
    await someone.patch(`/orgs/${target}`, { name: 'Renamed' }).expect(403);
    const suspended = (await someone.get(`/orgs/${target}`).expect(200)).body;
    expect(suspended).toMatchObject({ suspended: true, suspensionReason: 'Unpaid invoice from March' });
    expect((await founder.get(`/admin/orgs/${target}`).expect(200)).body).toMatchObject({
      suspended: true,
      suspensionReason: 'Unpaid invoice from March',
      members: [expect.objectContaining({ email: 'someone@example.com', role: 'owner' })],
    });
    await founder.post(`/admin/orgs/${target}/unsuspend`).expect(204);
    expect((await someone.get(`/orgs/${target}`).expect(200)).body.suspensionReason).toBeNull();
    await someone.patch(`/orgs/${target}`, { name: 'Renamed' }).expect(200);
  });

  it('returns field errors for bad input', async () => {
    const res = await t.client().post('/auth/sign-up', { name: '', email: 'not-an-email', password: 'short' }).expect(400);
    expect(Object.keys(res.body.fields).sort()).toEqual(['email', 'name', 'password']);
  });
});
