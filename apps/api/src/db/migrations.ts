/**
 * Numbered, forward-only migrations. Add a new entry to change the schema;
 * never edit one that has shipped. Kept in TypeScript so the build copies them.
 */
export const migrations: { id: string; sql: string }[] = [
  {
    id: '001_init',
    sql: `
      create table users (
        id uuid primary key default gen_random_uuid(),
        email text not null,
        name text not null,
        password_hash text not null,
        email_verified_at timestamptz,
        is_platform_admin boolean not null default false,
        created_at timestamptz not null default now()
      );
      create unique index users_email_key on users (lower(email));

      create table sessions (
        id uuid primary key default gen_random_uuid(),
        user_id uuid not null references users(id) on delete cascade,
        token_hash text not null unique,
        expires_at timestamptz not null,
        last_seen_at timestamptz not null default now(),
        user_agent text,
        ip text,
        created_at timestamptz not null default now()
      );
      create index sessions_user_idx on sessions (user_id);

      create table email_tokens (
        id uuid primary key default gen_random_uuid(),
        user_id uuid not null references users(id) on delete cascade,
        purpose text not null check (purpose in ('verify', 'reset')),
        token_hash text not null unique,
        expires_at timestamptz not null,
        used_at timestamptz,
        created_at timestamptz not null default now()
      );

      create table organizations (
        id uuid primary key default gen_random_uuid(),
        name text not null,
        slug text not null unique,
        plan text not null default 'free' check (plan in ('free', 'pro', 'business')),
        subscription_status text,
        stripe_customer_id text unique,
        stripe_subscription_id text,
        current_period_end timestamptz,
        cancel_at_period_end boolean not null default false,
        suspended_at timestamptz,
        created_at timestamptz not null default now()
      );

      create table memberships (
        org_id uuid not null references organizations(id) on delete cascade,
        user_id uuid not null references users(id) on delete cascade,
        role text not null check (role in ('owner', 'admin', 'member')),
        created_at timestamptz not null default now(),
        primary key (org_id, user_id)
      );
      create index memberships_user_idx on memberships (user_id);

      create table invitations (
        id uuid primary key default gen_random_uuid(),
        org_id uuid not null references organizations(id) on delete cascade,
        email text not null,
        role text not null check (role in ('owner', 'admin', 'member')),
        token_hash text not null unique,
        invited_by uuid references users(id) on delete set null,
        expires_at timestamptz not null,
        accepted_at timestamptz,
        revoked_at timestamptz,
        created_at timestamptz not null default now()
      );
      create unique index invitations_pending_key on invitations (org_id, lower(email))
        where accepted_at is null and revoked_at is null;

      create table billing_events (
        id text primary key,
        type text not null,
        received_at timestamptz not null default now(),
        processed_at timestamptz
      );

      create table audit_logs (
        id uuid primary key default gen_random_uuid(),
        org_id uuid references organizations(id) on delete cascade,
        actor_user_id uuid references users(id) on delete set null,
        action text not null,
        target text,
        metadata jsonb not null default '{}',
        ip text,
        created_at timestamptz not null default now()
      );
      create index audit_logs_org_time_idx on audit_logs (org_id, created_at desc);

      create table outbox_emails (
        id uuid primary key default gen_random_uuid(),
        to_email text not null,
        subject text not null,
        text_body text not null,
        html_body text not null,
        -- who caused the email (the inviter, for invitations); lets the demo inbox stay private
        sent_by uuid references users(id) on delete set null,
        sent_at timestamptz,
        error text,
        created_at timestamptz not null default now()
      );
      create index outbox_emails_time_idx on outbox_emails (created_at desc);
    `,
  },
  {
    id: '002_v2_features',
    sql: `
      -- Workspaces: why one was suspended, and the getting-started checklist.
      alter table organizations add column suspension_reason text;
      alter table organizations add column setup jsonb not null default '{}';
      -- Workspaces that already exist count as set up.
      update organizations set setup = '{"hidden": true}';

      -- People: a small profile photo (a data URL the browser has already shrunk) and two-step sign-in.
      alter table users add column avatar_url text;
      alter table users add column totp_secret text;
      alter table users add column totp_enabled_at timestamptz;

      create table recovery_codes (
        id uuid primary key default gen_random_uuid(),
        user_id uuid not null references users(id) on delete cascade,
        code_hash text not null,
        used_at timestamptz,
        created_at timestamptz not null default now()
      );
      create index recovery_codes_user_idx on recovery_codes (user_id);

      -- The short-lived ticket between "password was right" and "code was right".
      create table login_challenges (
        id uuid primary key default gen_random_uuid(),
        user_id uuid not null references users(id) on delete cascade,
        ticket_hash text not null unique,
        attempts int not null default 0,
        expires_at timestamptz not null,
        created_at timestamptz not null default now()
      );

      -- The offline billing provider keeps its state here, so it survives restarts and the seed can register a plan.
      create table fake_checkout_sessions (
        id text primary key,
        org_id uuid not null,
        plan text not null,
        customer_id text not null,
        used_at timestamptz,
        created_at timestamptz not null default now()
      );
      create table fake_subscriptions (
        id text primary key,
        customer_id text not null,
        org_id uuid,
        plan text not null,
        status text not null,
        current_period_end timestamptz,
        cancel_at_period_end boolean not null default false,
        created_at timestamptz not null default now()
      );
      create table fake_invoices (
        id text primary key,
        customer_id text not null,
        number text not null,
        description text not null,
        amount_cents int not null,
        status text not null,
        created_at timestamptz not null default now()
      );

      -- Developer access: API keys (only a hash is kept) and outgoing webhooks.
      create table api_keys (
        id uuid primary key default gen_random_uuid(),
        org_id uuid not null references organizations(id) on delete cascade,
        name text not null,
        prefix text not null,
        last_four text not null,
        key_hash text not null unique,
        created_by uuid references users(id) on delete set null,
        last_used_at timestamptz,
        revoked_at timestamptz,
        created_at timestamptz not null default now()
      );
      create index api_keys_org_idx on api_keys (org_id);

      create table webhooks (
        id uuid primary key default gen_random_uuid(),
        org_id uuid not null references organizations(id) on delete cascade,
        url text not null,
        secret text not null,
        events jsonb not null default '[]',
        created_by uuid references users(id) on delete set null,
        created_at timestamptz not null default now()
      );
      create index webhooks_org_idx on webhooks (org_id);

      create table webhook_deliveries (
        id uuid primary key default gen_random_uuid(),
        webhook_id uuid not null references webhooks(id) on delete cascade,
        event text not null,
        status_code int,
        ok boolean not null,
        error text,
        duration_ms int not null default 0,
        created_at timestamptz not null default now()
      );
      create index webhook_deliveries_hook_idx on webhook_deliveries (webhook_id, created_at desc);

      create index audit_logs_org_action_idx on audit_logs (org_id, action);

      -- Which log entries have been offered to webhooks. Older entries count as handled.
      alter table audit_logs add column webhooks_sent_at timestamptz;
      update audit_logs set webhooks_sent_at = created_at;
      create index audit_logs_unsent_idx on audit_logs (created_at) where webhooks_sent_at is null;
    `,
  },
];
