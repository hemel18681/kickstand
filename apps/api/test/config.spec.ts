import { loadConfig } from '../src/config';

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
});
