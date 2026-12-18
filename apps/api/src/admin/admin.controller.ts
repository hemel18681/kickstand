import { Controller, Get, HttpCode, Inject, NotFoundException, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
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

  @Get('orgs')
  async orgs(@Query('q') q = '') {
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
        order by o.created_at desc limit 100`,
      [q.trim()],
    );
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      plan: r.plan,
      status: r.subscription_status,
      suspended: r.suspended_at !== null,
      createdAt: r.created_at,
      members: Number(r.members),
      ownerEmail: r.owner_email,
    }));
  }

  @Get('users')
  async users(@Query('q') q = '') {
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
        order by u.created_at desc limit 100`,
      [q.trim()],
    );
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      email: r.email,
      verified: r.email_verified_at !== null,
      platformAdmin: r.is_platform_admin,
      createdAt: r.created_at,
      workspaces: Number(r.workspaces),
    }));
  }

  @HttpCode(204)
  @Post('orgs/:id/suspend')
  async suspend(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: SessionUser, @Req() req: AppRequest) {
    await this.setSuspended(id, true, user, clientIp(req));
  }

  @HttpCode(204)
  @Post('orgs/:id/unsuspend')
  async unsuspend(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: SessionUser, @Req() req: AppRequest) {
    await this.setSuspended(id, false, user, clientIp(req));
  }

  private async setSuspended(id: string, suspend: boolean, user: SessionUser, ip?: string) {
    const rows = await this.db.query(
      `update organizations set suspended_at = ${suspend ? 'coalesce(suspended_at, now())' : 'null'} where id = $1 returning id`,
      [id],
    );
    if (!rows.length) throw new NotFoundException('Workspace not found');
    await this.audit.record({
      orgId: id,
      actorUserId: user.id,
      action: suspend ? 'admin.org_suspended' : 'admin.org_unsuspended',
      metadata: { by: user.email },
      ip,
    });
  }
}
