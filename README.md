<!-- client-readme -->
# Kickstand

**A production-minded multi-tenant SaaS starter: accounts, workspaces and roles, Stripe billing with seat limits, audit log and admin panel.**

[![CI](https://github.com/hemel18681/kickstand/actions/workflows/ci.yml/badge.svg)](https://github.com/hemel18681/kickstand/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
![Node 22](https://img.shields.io/badge/Node-22-339933?logo=nodedotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![NestJS](https://img.shields.io/badge/NestJS-11-E0234E?logo=nestjs&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)
![Postgres](https://img.shields.io/badge/Postgres-16-4169E1?logo=postgresql&logoColor=white)
![Stripe](https://img.shields.io/badge/Stripe-billing-635BFF?logo=stripe&logoColor=white)
![Terraform](https://img.shields.io/badge/Terraform-AWS-844FBA?logo=terraform&logoColor=white)

[Features](#features) · [Screenshots](#screenshots) · [Architecture](#architecture) · [Quick start](#quick-start) · [Tests](#tests) · [Status and roadmap](#status-and-roadmap)

Kickstand is the part of a SaaS product that every customer expects on day one and nobody wants to build twice: sign-up and sign-in, workspaces, invitations, roles, Stripe billing with seat limits, an audit log and an admin panel. It runs locally with no accounts at all, and the public demo runs on free tiers.

## Highlights

- Multi-tenant from the first line: every workspace route checks membership and role on the server, and outsiders get a 404.
- Stripe Checkout and customer portal, signature-checked webhooks that are processed once and survive retries and out-of-order events.
- Seat limits per plan, invitations, owner, admin and member roles, an audit log and a platform admin panel.
- Cookie sessions you can see and revoke, two-step sign-in with an authenticator app and recovery codes, CSRF protection, rate limits and config that refuses to start in production without a database.
- A developer area: API keys for a small public API, and signed webhooks with a test button and a delivery log.
- Runs with no accounts at all (built-in Postgres and fake billing), deploys free, and ships a Terraform draft for AWS ECS Fargate.

## Tech stack

| Layer | Technology |
| --- | --- |
| API | NestJS 11, TypeScript, plain SQL with pg |
| Web | Next.js 16, React 19 |
| Data | Postgres 16 (PGlite for tests and zero-setup development) |
| Payments | Stripe Checkout, customer portal and webhooks (test mode) |
| Ops | Docker, GitHub Actions, Terraform for AWS (ECS Fargate, ALB, RDS, SQS) |

## Screenshots

**Live demo: [kickstand-demo.vercel.app](https://kickstand-demo.vercel.app)**. Open [/demo](https://kickstand-demo.vercel.app/demo) to sign in as a sample owner, member or platform admin with one click. The demo data resets every night, and billing and email run in demo mode (no real charges or mail). To run it yourself, follow the [quick start](#quick-start): it runs locally in a few minutes with no accounts.

<!-- Add images to docs/screenshots/ and list them here, for example:
![Dashboard](docs/screenshots/dashboard.png) -->

## Demo logins

| Who | Where or sign-in | Notes |
| --- | --- | --- |
| Workspace owner | `maya@northwind.example` | Password `kickstand-demo-1` |
| Platform admin | `founder@kickstand.dev` | Password `kickstand-demo-1` |
| Others | `tomas@`, `priya@`, `sam@northwind.example`, `lena@brightside.example` | Same password. Run `npm run seed` first. |

On a hosted demo (`PUBLIC_DEMO=true`) the `/demo` page signs you in as any of these with one click.

## Features

- **Accounts:** sign-up, sign-in, sign-out, email confirmation (with a resend link), password reset and change, a profile photo, and deleting your own account. Sessions are random tokens in an HTTP-only cookie; only their SHA-256 hash is stored. You can see each signed-in device, sign one out, or sign out everywhere.
- **Two-step sign-in:** time-based codes from any authenticator app (RFC 6238), set up with a setup key or an `otpauth://` link, plus ten one-time recovery codes that can be downloaded and replaced.
- **Workspaces:** one person can own or belong to several. Every workspace route checks membership first and answers 404 to outsiders, so ids can't be probed.
- **Roles:** owner, admin and member, enforced on the server. The last owner can't be demoted or removed. Admins can't create owners or remove other admins.
- **Workspace settings:** rename, hand ownership to another member, leave, or delete the workspace after typing its name.
- **Invitations:** by email, with pending, expired and cancelled states, resend, and a copyable invite link. Seats count members plus pending invitations, and an invitation over the plan's limit is refused with a 402 and an upgrade link.
- **Billing:** Free (3 seats), Pro (10 seats, $19) and Business (50 seats, $49). Upgrades through Stripe Checkout, changes and cancellation through the Stripe portal. Webhooks are signature-checked, processed once (a row lock on the event id) and read the live subscription, so retried or out-of-order events can't leave the wrong plan. Failed payments show a notice in the app. Before any plan change the app shows what you pay now and next, and whether your team fits; downgrading to Free keeps the paid plan until the period ends and can be undone. Past invoices are listed on the billing page.
- **Audit log:** every change to members, roles, plans, keys, webhooks and settings, with who and when. Filter by kind of change or by person, search, and download the result as CSV. The Free plan shows the last 30 days.
- **Developers:** API keys (shown once, stored as a hash, with last-used time) for a read-only public API (`GET /api/v1/workspace`, `GET /api/v1/members` with `Authorization: Bearer <key>`), and webhooks for member, invitation, billing and workspace events. Each delivery is signed with `Kickstand-Signature: t=<seconds>,v1=<HMAC-SHA256 of "t.body">`, and the last ten deliveries are kept with their status.
- **Admin panel:** totals, estimated monthly revenue, paged and searchable lists of workspaces and people, a detail page for each, and suspend (with a required reason, shown to the workspace) or restore a workspace (members keep read access).
- **Public pages:** landing page with pricing and FAQ, privacy and terms templates, a share image for links, and a one-click demo page for hosted demos.
- **Request safety:** CSRF protection (JSON only, allowed origins only), rate limits with a tighter limit on sign-in and reset, 100 KB body limit, security headers on the web app, and config that refuses to start in production without a database.
- **Desktop and phone:** one layout from 1440 px down to 360 px. Under 900 px the side menu becomes a top bar with a Menu button that opens a drawer (closes on a link, Escape or a tap outside; focus moves in and back). Under 640 px the team and admin tables turn into one card per row, and buttons and search go full width. Breakpoints are listed at the top of the media queries in `apps/web/app/globals.css`.
- **Brand and states:** a logo and favicon (`apps/web/app/icon.svg`) from the same mark, a page loader with the mark while the app opens, inline loaders and busy buttons, an empty state on every list that can be empty, a 404 page, an error page with a Try again button, and a title on every browser tab (`apps/web/lib/titles.ts`, tested against the menu).
- **Offline mode:** with `BILLING_PROVIDER=fake` the app shows its own demo checkout and portal pages, so the whole billing story can be clicked through without a Stripe account.

## Architecture

```mermaid
flowchart LR
  B[Browser] --> WEB[Next.js web app]
  WEB -->|/api/* rewrite, first-party cookie| API[NestJS API]
  API --> DB[(Postgres 16)]
  API --> MAIL[SMTP or console]
  API -->|Checkout and portal sessions| STRIPE[Stripe]
  STRIPE -->|signed webhook| API
```

- The browser only ever talks to the web app's origin; the web app forwards `/api/*` to the API. The session cookie is first-party and `SameSite=Lax`, with no CORS to configure.
- Guards run in this order: rate limit, session (`@Public`, `@RequireVerified`, `@PlatformAdmin`), then workspace membership and role (`@OrgRoles`). Suspended workspaces refuse anything but reads.
- Billing sits behind a small `BillingProvider` interface with a Stripe and a fake implementation. Plan limits live in `apps/api/src/billing/plans.ts`; the web pricing copy has a test that fails if the two drift apart.
- Emails are written to an `outbox_emails` table before they are sent, which gives a record and powers the demo inbox.

```
apps/api     NestJS API: src/{auth,orgs,billing,admin,audit,mail,db,common}, test/
apps/web     Next.js app: app/ (pages), components/, lib/
infra/       Terraform draft for AWS
```

## Quick start

You need Node 22.18 or newer.

### Fastest: no database server, no accounts

```bash
npm install
npm run seed       # demo workspaces and people, in apps/api/.data
npm run dev:api    # http://localhost:3001/api
npm run dev:web    # http://localhost:3000
```

Sign in as `maya@northwind.example` (owner of Northwind Studio, on Pro) or `founder@kickstand.dev` (platform admin). Every demo account's password is `kickstand-demo-1`. Emails are printed in the API's console. Copy `.env.example` to `.env` to change anything.

### Stripe test mode (free)

1. In the Stripe dashboard, in test mode, create a product with two monthly prices ($19 and $49).
2. In `.env`: `BILLING_PROVIDER=stripe`, `STRIPE_SECRET_KEY=sk_test_...`, `STRIPE_PRICE_PRO=price_...`, `STRIPE_PRICE_BUSINESS=price_...`.
3. Forward webhooks with the Stripe CLI and put the secret it prints in `STRIPE_WEBHOOK_SECRET`:
   `stripe listen --forward-to localhost:3001/api/billing/webhook`
4. Pay with card `4242 4242 4242 4242`, any future date and any CVC. To see the failed-payment notice, use the Stripe dashboard's test clocks or `stripe trigger invoice.payment_failed`.

### Everything in Docker

```bash
docker compose up --build
docker compose exec api node dist/scripts/seed.js
```

Web on http://localhost:3000, caught emails in Mailpit on http://localhost:8025, Postgres on 5432.

## Configuration

All settings are environment variables, checked at start-up; a typo stops the API with a clear message. `.env.example` lists every one with its default. The ones you'll touch:

| Variable | What it does |
| --- | --- |
| `APP_URL` | The web app's address. Used in email links, and the only origin allowed to post. |
| `DATABASE_URL` | Postgres. Empty means PGlite in a local folder (development only). |
| `ADMIN_EMAILS` | Comma-separated emails that get the admin panel. |
| `BILLING_PROVIDER` | `fake` (default) or `stripe`, which needs the four `STRIPE_*` settings. |
| `MAIL_TRANSPORT` | `log` (default), `smtp` with `SMTP_URL`, or `none`. |
| `TRUST_PROXY` | How many proxies sit in front of the API: 1 in production, 2 for Vercel to Render. |
| `DEMO_INBOX` | Public demo only: shows signed-in people the emails sent to them. |
| `PUBLIC_DEMO` | Public demo only: turns on the one-click `/demo` sign-in and allows `npm run reset-demo`. The web app reads it from the API, so there is nothing to set at build time. |
| `API_ORIGIN` | Web app, at build time: where `/api/*` is forwarded. |
| `NEXT_PUBLIC_SITE_URL` | Web app, at build time: the public address, used for share images and links. |
| `NEXT_PUBLIC_REPO_URL` | Web app, optional: adds a "Source code" link to the site footer. |

## Tests

```bash
npm test                 # API on PGlite, plus the web helpers
TEST_DATABASE_URL=postgres://user:pass@localhost:5432/postgres npm test -w apps/api   # API on real Postgres
npm run typecheck
npm run build
# Browser tests: seed, start the API with PUBLIC_DEMO=true and DEMO_INBOX=true, start the web app, then
npx playwright install chromium && npm run test:e2e -w apps/web
```

The API suite (55 tests) drives the real HTTP app end to end: the full owner, admin and member story; workspace isolation on every route; the demo inbox's scope; CSRF, cookie flags, rate limits and body limits; Stripe webhooks with real signatures, duplicates, out-of-order events, failed payments and cancellation; and config validation; plus two-step sign-in, sessions, profile and account deletion, workspace hand-over and deletion, plan previews, audit filters and CSV, API keys and the public API, webhook signatures, admin paging and suspension reasons, and the demo reset. Each test file gets its own fresh database. The browser suite (Playwright, 16 tests) signs in on the demo and checks the app shell layout on desktop and phone, the demo bar for sample people and for people with their own account, and the confirm-email page. CI runs the API suite on PGlite and on Postgres 16, runs the browser suite against a production build, builds both Docker images and validates the Terraform.

## Deploy at zero cost

| Part | Free option | Settings |
| --- | --- | --- |
| Web app | Vercel Hobby | Root directory `apps/web`. `API_ORIGIN=https://<your-api>.onrender.com`, `NEXT_PUBLIC_SITE_URL=https://<your-app>.vercel.app`. |
| API | Render free web service | Docker, `apps/api/Dockerfile`, build context the repository root. `NODE_ENV=production`, `APP_URL=https://<your-app>.vercel.app`, `TRUST_PROXY=2`, `DEMO_INBOX=true`, `PUBLIC_DEMO=true`, `ADMIN_EMAILS`. |
| Database | Neon free Postgres | `DATABASE_URL` from Neon, with `?sslmode=require`. |
| Billing | Stripe test mode | Webhook endpoint `https://<your-api>.onrender.com/api/billing/webhook`. |

Render's free services sleep after about 15 minutes without traffic, so the first request after a pause takes a little while. Run the seed once against Neon from your machine: `DATABASE_URL=... npm run seed`. To wipe a public demo back to its starting data (for example from a daily scheduled job): `PUBLIC_DEMO=true DATABASE_URL=... npm run reset-demo`. It refuses to run without `PUBLIC_DEMO=true`.

For AWS, `infra/terraform` is a reviewed draft (ECR, ECS Fargate behind an ALB with `/api/*` routed to the API, RDS Postgres with a managed password, Secrets Manager, SQS with a dead-letter queue). It passes `terraform validate`; it has not been applied, and applying it costs money. See `infra/terraform/README.md`.

## Design decisions

- **Cookie sessions, not JWTs.** Sessions can be revoked at once (sign out everywhere, password reset), and nothing sensitive lives in browser storage.
- **One origin through the web app's proxy.** Keeps the cookie first-party and removes CORS, which is the most common source of auth bugs in split deployments.
- **404 for other workspaces.** Outsiders can't tell a real workspace id from a made-up one.
- **Plain SQL with `pg`, no ORM.** Every tenant check is visible in the query, and the same SQL runs on PGlite in tests.
- **Plan from the live subscription.** The webhook handler reads the subscription's current state from Stripe instead of trusting the event's order.
- **One menu list for desktop and phone.** `apps/web/lib/nav.ts` feeds both the side menu and the phone drawer, and names the page in the phone top bar, so the two can't drift apart.
- **Seats include pending invitations.** A workspace can't invite past its plan and then accept everyone at once.

## Status and roadmap

Checked here: both test suites, type checks, the production builds, the seed on PGlite and Postgres, `terraform validate`, and a smoke test of every page and the fake billing flow through the web app's proxy.

Not yet checked:

- A real phone. Version 2 was clicked through by hand in Chrome at desktop and 390 px widths, retested after its fixes on Dec 21, 2026 and checked again on Dec 23.
- A real Stripe test-mode checkout and portal session (the Stripe code is tested with signed events and a mocked Stripe client).
- The Docker images (CI builds them; they weren't built here) and the Docker Compose stack.
- Sending real email over SMTP.
- Applying the Terraform, and the LocalStack profile.

Version 2 (two-step sign-in, sessions, profile, account and workspace deletion, the developer area, plan previews, audit filters and the admin detail pages) passes the 54 API tests on PGlite and on Postgres 16, the 24 web tests, the type checks and the production build.

Not built: social sign-in, a QR code for two-step setup (the setup key and link work with every authenticator app), usage-based billing, and the email queue worker that the Terraform's SQS queue is for.

## License

Released under the [MIT License](LICENSE).

## Author

Built by **Asif Uddin Ahmed Hemel** ([@hemel18681](https://github.com/hemel18681)), a senior full-stack engineer working with Node.js, NestJS, React and AWS. Available for freelance projects; open an issue or reach out through GitHub.
