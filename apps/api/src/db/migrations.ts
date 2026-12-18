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
];
