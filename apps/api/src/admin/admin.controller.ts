import { Body, Controller, Get, HttpCode, Inject, NotFoundException, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import { z } from 'zod';
import { parseBody } from '../common/validation';
import { AuditService } from '../audit/audit.service';
import { PLANS, PlanId } from '../billing/plans';
import { PlatformAdmin } from '../common/decorators';
import { clientIp, CurrentUser } from '../common/request';
import type { AppRequest, SessionUser } from '../common/request';
import { DB, Db } from '../db/db';

/** The founder's own view of the business. Only users listed in ADMIN_EMAILS get in. */
@PlatformAdmin()
@Controller('admin')
export class AdminController {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly audit: AuditService,
  ) {}

  @Get('stats')
  async stats() {
    const [totals] = await this.db.query<{ users: number; orgs: number; new_users_7d: number; suspended: number }>(
      `select (select count(*) from users) as users,
              (select count(*) from organizations) as orgs,
              (select count(*) from users where created_at > now() - interval '7 days') as new_users_7d,
              (select count(*) from organizations where suspended_at is not null) as suspended`,
    );
    const byPlan = await this.db.query<{ plan: PlanId; n: number }>(
      `select plan, count(*) as n from organizations group by plan`,
    );
    const counts = Object.fromEntries(byPlan.map((r) => [r.plan, Number(r.n)])) as Partial<Record<PlanId, number>>;
    // Estimate from list prices; Stripe's dashboard has the exact figure after discounts and tax.
    const mrr = (counts.pro ?? 0) * PLANS.pro.priceMonthly + (counts.business ?? 0) * PLANS.business.priceMonthly;
    return {
      users: Number(totals.users),
      workspaces: Number(totals.orgs),
      newUsers7d: Number(totals.new_users_7d),
      suspended: Number(totals.suspended),
      plans: { free: counts.free ?? 0, pro: counts.pro ?? 0, business: counts.business ?? 0 },
      estimatedMrr: mrr,
    };
  }

  /** Paged: `page` from 1, 25 a page. Answers { items, total, page, pageSize }. */
  @Get('orgs')
  async orgs(@Query('q') q = '', @Query('page') page?: string) {
    const { limit, offset, current } = paging(page);
    const [{ n }] = await this.db.query<{ n: number }>(
      `select count(*) as n from organizations o where $1 = '' or o.name ilike '%' || $1 || '%' or o.slug ilike '%' || $1 || '%'`,
      [q.trim()],
    );
    const rows = await this.db.query<{
      id: string;
      name: string;
      plan: PlanId;
      subscription_status: string | null;
      suspended_at: Date | null;
      created_at: Date;
      members: number;
      owner_email: string | null;
    }>(
      `select o.id, o.name, o.plan, o.subscription_status, o.suspended_at, o.created_at,
              (select count(*) from memberships m where m.org_id = o.id) as members,
              (select u.email from memberships m join users u on u.id = m.user_id
                where m.org_id = o.id and m.role = 'owner' order by m.created_at limit 1) as owner_email
         from organizations o
        where $1 = '' or o.name ilike '%' || $1 || '%' or o.slug ilike '%' || $1 || '%'
        order by o.created_at desc limit $2 offset $3`,
      [q.trim(), limit, offset],
    );
    const items = rows.map((r) => ({
      id: r.id,
      name: r.name,
      plan: r.plan,
      status: r.subscription_status,
      suspended: r.suspended_at !== null,
      createdAt: r.created_at,
      members: Number(r.members),
      ownerEmail: r.owner_email,
    }));
    return { items, total: Number(n), page: current, pageSize: limit };
  }

  @Get('users')
  async users(@Query('q') q = '', @Query('page') page?: string) {
    const { limit, offset, current } = paging(page);
    const [{ n }] = await this.db.query<{ n: number }>(
      `select count(*) as n from users u where $1 = '' or u.email ilike '%' || $1 || '%' or u.name ilike '%' || $1 || '%'`,
      [q.trim()],
    );
    const rows = await this.db.query<{
      id: string;
      name: string;
      email: string;
      email_verified_at: Date | null;
      is_platform_admin: boolean;
      created_at: Date;
      workspaces: number;
    }>(
      `select u.id, u.name, u.email, u.email_verified_at, u.is_platform_admin, u.created_at,
              (select count(*) from memberships m where m.user_id = u.id) as workspaces
         from users u
        where $1 = '' or u.email ilike '%' || $1 || '%' or u.name ilike '%' || $1 || '%'
        order by u.created_at desc limit $2 offset $3`,
      [q.trim(), limit, offset],
    );
    const items = rows.map((r) => ({
      id: r.id,
      name: r.name,
      email: r.email,
      verified: r.email_verified_at !== null,
      platformAdmin: r.is_platform_admin,
      createdAt: r.created_at,
      workspaces: Number(r.workspaces),
    }));
    return { items, total: Number(n), page: current, pageSize: limit };
  }

  /** One workspace in full: its people, plan, suspension and latest activity. */
  @Get('orgs/:id')
  async org(@Param('id', ParseUUIDPipe) id: string) {
    const [o] = await this.db.query<{
      id: string;
      name: string;
      slug: string;
      plan: PlanId;
      subscription_status: string | null;
      current_period_end: Date | null;
      cancel_at_period_end: boolean;
      stripe_customer_id: string | null;
      suspended_at: Date | null;
      suspension_reason: string | null;
      created_at: Date;
    }>(
      `select id, name, slug, plan, subscription_status, current_period_end, cancel_at_period_end, stripe_customer_id,
              suspended_at, suspension_reason, created_at
         from organizations where id = $1`,
      [id],
    );
    if (!o) throw new NotFoundException('Workspace not found');
    const members = await this.db.query<{ user_id: string; name: string; email: string; role: string; created_at: Date }>(
      `select m.user_id, u.name, u.email, m.role, m.created_at from memberships m join users u on u.id = m.user_id
        where m.org_id = $1 order by case m.role when 'owner' then 0 when 'admin' then 1 else 2 end, u.name`,
      [id],
    );
    return {
      id: o.id,
      name: o.name,
      slug: o.slug,
      plan: o.plan,
      status: o.subscription_status,
      currentPeriodEnd: o.current_period_end,
      cancelAtPeriodEnd: o.cancel_at_period_end,
      billingCustomer: o.stripe_customer_id,
      suspended: o.suspended_at !== null,
      suspendedAt: o.suspended_at,
      suspensionReason: o.suspension_reason,
      createdAt: o.created_at,
      members: members.map((m) => ({ userId: m.user_id, name: m.name, email: m.email, role: m.role, joinedAt: m.created_at })),
      activity: await this.audit.list(id, 20),
    };
  }

  /** One person: their workspaces and how they sign in. Never their password or codes. */
  @Get('users/:id')
  async user(@Param('id', ParseUUIDPipe) id: string) {
    const [u] = await this.db.query<{
      id: string;
      name: string;
      email: string;
      email_verified_at: Date | null;
      is_platform_admin: boolean;
      totp_enabled_at: Date | null;
      created_at: Date;
      last_seen_at: Date | null;
      sessions: number;
    }>(
      `select u.id, u.name, u.email, u.email_verified_at, u.is_platform_admin, u.totp_enabled_at, u.created_at,
              (select max(s.last_seen_at) from sessions s where s.user_id = u.id) as last_seen_at,
              (select count(*) from sessions s where s.user_id = u.id and s.expires_at > now()) as sessions
         from users u where u.id = $1`,
      [id],
    );
    if (!u) throw new NotFoundException('Person not found');
    const workspaces = await this.db.query<{ id: string; name: string; plan: PlanId; role: string; suspended_at: Date | null }>(
      `select o.id, o.name, o.plan, m.role, o.suspended_at from memberships m join organizations o on o.id = m.org_id
        where m.user_id = $1 order by m.created_at`,
      [id],
    );
    return {
      id: u.id,
      name: u.name,
      email: u.email,
      verified: u.email_verified_at !== null,
      platformAdmin: u.is_platform_admin,
      twoFactor: u.totp_enabled_at !== null,
      createdAt: u.created_at,
      lastSeenAt: u.last_seen_at,
      activeSessions: Number(u.sessions),
      workspaces: workspaces.map((w) => ({ id: w.id, name: w.name, plan: w.plan, role: w.role, suspended: w.suspended_at !== null })),
    };
  }

  /** The reason is shown to the workspace's members, so write it for them. */
  @HttpCode(204)
  @Post('orgs/:id/suspend')
  async suspend(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: SessionUser, @Body() body: unknown, @Req() req: AppRequest) {
    const { reason } = parseBody(
      z.object({ reason: z.string().trim().min(3, 'Say why, in a few words. Members will see it.').max(300, 'Use at most 300 characters') }),
      body,
    );
    await this.setSuspended(id, true, user, clientIp(req), reason);
  }

  @HttpCode(204)
  @Post('orgs/:id/unsuspend')
  async unsuspend(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: SessionUser, @Req() req: AppRequest) {
    await this.setSuspended(id, false, user, clientIp(req));
  }

  private async setSuspended(id: string, suspend: boolean, user: SessionUser, ip?: string, reason?: string) {
    const rows = await this.db.query(
      `update organizations set suspended_at = ${suspend ? 'coalesce(suspended_at, now())' : 'null'}, suspension_reason = $2
        where id = $1 returning id`,
      [id, suspend ? reason ?? null : null],
    );
    if (!rows.length) throw new NotFoundException('Workspace not found');
    await this.audit.record({
      orgId: id,
      actorUserId: user.id,
      action: suspend ? 'admin.org_suspended' : 'admin.org_unsuspended',
      metadata: { by: user.email, ...(reason ? { reason } : {}) },
      ip,
    });
  }
}

const PAGE_SIZE = 25;

function paging(page?: string) {
  const current = Math.max(1, Math.min(Number.parseInt(page ?? '1', 10) || 1, 10_000));
  return { limit: PAGE_SIZE, offset: (current - 1) * PAGE_SIZE, current };
}
