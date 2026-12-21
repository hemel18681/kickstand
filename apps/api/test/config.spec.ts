import { inboxMode, loadConfig } from '../src/config';

describe('config', () => {
  it('has safe defaults for local development', () => {
    const c = loadConfig({});
    expect(c.billing.provider).toBe('fake');
    expect(c.databaseUrl).toBeUndefined();
    expect(c.session.secure).toBe(false);
    expect(c.allowedOrigins).toEqual(['http://localhost:3000']);
  });

  it('needs every Stripe setting when Stripe is chosen', () => {
    expect(() => loadConfig({ BILLING_PROVIDER: 'stripe', STRIPE_SECRET_KEY: 'sk_test_x' })).toThrow(/STRIPE_WEBHOOK_SECRET/);
  });

  it('turns on secure cookies in production', () => {
    expect(loadConfig({ NODE_ENV: 'production', DATABASE_URL: 'postgres://x@db/x' }).session.secure).toBe(true);
    expect(() => loadConfig({ NODE_ENV: 'production' })).toThrow(/DATABASE_URL/);
  });

  it('trusts one proxy in production and takes a count for longer chains', () => {
    expect(loadConfig({}).trustProxy).toBe(0);
    expect(loadConfig({ NODE_ENV: 'production', DATABASE_URL: 'postgres://x@db/x' }).trustProxy).toBe(1);
    expect(loadConfig({ TRUST_PROXY: '2' }).trustProxy).toBe(2);
    expect(loadConfig({ TRUST_PROXY: 'true' }).trustProxy).toBe(1);
    expect(() => loadConfig({ TRUST_PROXY: 'lots' })).toThrow(/TRUST_PROXY/);
  });

  it('lower-cases admin emails', () => {
    expect(loadConfig({ ADMIN_EMAILS: 'Founder@Example.com, ops@example.com' }).adminEmails).toEqual([
      'founder@example.com',
      'ops@example.com',
    ]);
  });

  it('shows the email inbox only on a local development setup, unless told', () => {
    expect(inboxMode(undefined, 'development', 'log', 'http://localhost:3200')).toBe('local');
    expect(inboxMode(undefined, 'development', 'log', 'http://127.0.0.1:3000')).toBe('local');
    expect(inboxMode(undefined, 'development', 'smtp', 'http://localhost:3200')).toBe('off');
    expect(inboxMode(undefined, 'development', 'log', 'https://demo.example.com')).toBe('off');
    expect(inboxMode(undefined, 'production', 'log', 'http://localhost:3200')).toBe('off');
    expect(inboxMode(undefined, 'test', 'log', 'http://localhost:3200')).toBe('off');
    expect(inboxMode(true, 'production', 'smtp', 'https://demo.example.com')).toBe('demo');
    expect(inboxMode(false, 'development', 'log', 'http://localhost:3200')).toBe('off');
    expect(loadConfig({ DEMO_INBOX: 'true' }).inbox).toBe('demo');
    expect(loadConfig({}).publicDemo).toBe(false);
  });
});
