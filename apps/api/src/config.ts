import { z } from 'zod';

/**
 * Every setting comes from environment variables and is checked once at start-up,
 * so a typo fails loudly instead of half-working in production.
 */
const bool = z
  .enum(['true', 'false', '1', '0', ''])
  .optional()
  .transform((v) => (v === undefined || v === '' ? undefined : v === 'true' || v === '1'));

const list = z
  .string()
  .optional()
  .transform((v) =>
    (v ?? '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(3001),
    /** Public address of the web console; used in email links and Stripe return URLs. */
    APP_URL: z.string().url().default('http://localhost:3000'),
    /** Extra origins allowed to send state-changing requests (APP_URL is always allowed). */
    ALLOWED_ORIGINS: list,
    /** Postgres connection string. Leave empty to use PGlite (Postgres in WebAssembly). */
    DATABASE_URL: z.string().optional(),
    /** Folder for PGlite data. Empty means in memory (lost on restart). */
    PGLITE_DIR: z.string().optional(),
    SESSION_COOKIE_NAME: z.string().default('ks_session'),
    SESSION_TTL_DAYS: z.coerce.number().int().positive().default(30),
    COOKIE_SECURE: bool,
    /**
     * How many proxies sit in front of the API, so rate limits see the visitor's real IP.
     * 1 behind one load balancer (Render, an AWS ALB); 2 when the web app's /api rewrite
     * on Vercel forwards to Render. true means 1, false or 0 means none.
     */
    TRUST_PROXY: z
      .string()
      .optional()
      .transform((v, ctx) => {
        if (v === undefined || v === '') return undefined;
        if (v === 'true') return 1;
        if (v === 'false') return 0;
        const n = Number(v);
        if (!Number.isInteger(n) || n < 0 || n > 10) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'use a number of proxies (0 to 10), true or false' });
          return z.NEVER;
        }
        return n;
      }),
    /** Emails that become platform admins when they sign up or sign in. */
    ADMIN_EMAILS: list,
    RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(120),
    AUTH_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(5),
    BILLING_PROVIDER: z.enum(['fake', 'stripe']).default('fake'),
    STRIPE_SECRET_KEY: z.string().optional(),
    STRIPE_WEBHOOK_SECRET: z.string().optional(),
    STRIPE_PRICE_PRO: z.string().optional(),
    STRIPE_PRICE_BUSINESS: z.string().optional(),
    MAIL_TRANSPORT: z.enum(['log', 'smtp', 'none']).default('log'),
    SMTP_URL: z.string().optional(),
    MAIL_FROM: z.string().default('Kickstand <no-reply@kickstand.local>'),
    /**
     * Demo inbox at /api/dev/inbox. Unset: on for local development with MAIL_TRANSPORT=log
     * (every email, on your own computer only); off everywhere else. true: the hosted-demo
     * inbox (each visitor sees only their own mail, never reset links). false: always off.
     */
    DEMO_INBOX: bool,
    /** Hosted live demo: one-click sign-in as the seeded people, and a notice on every page. */
    PUBLIC_DEMO: bool,
  })
  .superRefine((env, ctx) => {
    if (env.BILLING_PROVIDER === 'stripe') {
      for (const key of ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'STRIPE_PRICE_PRO', 'STRIPE_PRICE_BUSINESS'] as const) {
        if (!env[key]) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [key], message: 'required when BILLING_PROVIDER=stripe' });
      }
    }
    if (env.NODE_ENV === 'production' && !env.DATABASE_URL) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['DATABASE_URL'], message: 'required when NODE_ENV=production (PGlite is for development and tests)' });
    }
    if (env.MAIL_TRANSPORT === 'smtp' && !env.SMTP_URL) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['SMTP_URL'], message: 'required when MAIL_TRANSPORT=smtp' });
    }
  });

export type AppConfig = ReturnType<typeof loadConfig>;

export function loadConfig(env: Record<string, string | undefined> = process.env) {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid configuration:\n${lines.join('\n')}`);
  }
  const e = parsed.data;
  const isProd = e.NODE_ENV === 'production';
  const appOrigin = new URL(e.APP_URL).origin;
  return {
    env: e.NODE_ENV,
    isProd,
    port: e.PORT,
    appUrl: e.APP_URL.replace(/\/$/, ''),
    allowedOrigins: [appOrigin, ...e.ALLOWED_ORIGINS],
    databaseUrl: e.DATABASE_URL || undefined,
    // Development keeps PGlite data on disk between restarts; tests use a fresh in-memory database.
    pgliteDir: e.PGLITE_DIR || (e.NODE_ENV === 'development' ? './.data/pglite' : undefined),
    session: {
      cookieName: e.SESSION_COOKIE_NAME,
      ttlDays: e.SESSION_TTL_DAYS,
      secure: e.COOKIE_SECURE ?? isProd,
    },
    trustProxy: e.TRUST_PROXY ?? (isProd ? 1 : 0),
    adminEmails: e.ADMIN_EMAILS,
    rateLimit: { perMinute: e.RATE_LIMIT_PER_MINUTE, authPerMinute: e.AUTH_RATE_LIMIT_PER_MINUTE },
    billing: {
      provider: e.BILLING_PROVIDER,
      stripeSecretKey: e.STRIPE_SECRET_KEY,
      stripeWebhookSecret: e.STRIPE_WEBHOOK_SECRET,
      prices: { pro: e.STRIPE_PRICE_PRO, business: e.STRIPE_PRICE_BUSINESS },
    },
    mail: { transport: e.MAIL_TRANSPORT, smtpUrl: e.SMTP_URL, from: e.MAIL_FROM },
    inbox: inboxMode(e.DEMO_INBOX, e.NODE_ENV, e.MAIL_TRANSPORT, e.APP_URL),
    publicDemo: e.PUBLIC_DEMO ?? false,
  };
}

export type InboxMode = 'off' | 'local' | 'demo';

/**
 * 'local' shows every email (reset links too), so it is only allowed for a development
 * server whose console runs on this computer. 'demo' is the privacy-safe hosted version.
 */
export function inboxMode(flag: boolean | undefined, nodeEnv: string, transport: string, appUrl: string): InboxMode {
  if (flag === true) return 'demo';
  if (flag === false) return 'off';
  const host = new URL(appUrl).hostname;
  const onThisComputer = ['localhost', '127.0.0.1', '[::1]', '::1'].includes(host);
  return nodeEnv === 'development' && transport === 'log' && onThisComputer ? 'local' : 'off';
}

export const CONFIG = Symbol('CONFIG');
