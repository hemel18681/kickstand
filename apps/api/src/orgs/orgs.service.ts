import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { AuditService, auditWindowStart } from '../audit/audit.service';
import { BillingService } from '../billing/billing.service';
import type { OrgContext, SessionUser } from '../common/request';
import type { Role } from '../common/validation';
import { DB, Db, Queryable } from '../db/db';

export function slugify(name: string): string {
  const base = name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `${base || 'workspace'}-${randomBytes(3).toString('hex')}`;
}

type SetupFlags = { hidden?: boolean; planReviewed?: boolean; activityViewed?: boolean };
export type SetupStep = 'planReviewed' | 'activityViewed' | 'hidden' | 'shown';

@Injectable()
export class OrgsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly audit: AuditService,
    private readonly billing: BillingService,
  ) {}

  /** Creates a workspace with `userId` as its first owner. Pass a transaction to join a larger change. */
  async create(userId: string, name: string, tx?: Queryable, ip?: string) {
    const run = async (q: Queryable) => {
      const [org] = await q.query<{ id: string; name: string; slug: string }>(
        'insert into organizations (name, slug) values ($1, $2) returning id, name, slug',
        [name, slugify(name)],
      );
      await q.query(`insert into memberships (org_id, user_id, role) values ($1, $2, 'owner')`, [org.id, userId]);
      await this.audit.record({ orgId: org.id, actorUserId: userId, action: 'org.created', target: name, ip }, q);
      return org;
    };
    return tx ? run(tx) : this.db.transaction(run);
  }

  /** Workspaces the user belongs to, for the switcher. */
  async listForUser(userId: string) {
    const rows = await this.db.query<{
      id: string;
      name: string;
      slug: string;
      plan: string;
      role: Role;
      suspended_at: Date | null;
      suspension_reason: string | null;
    }>(
      `select o.id, o.name, o.slug, o.plan, m.role, o.suspended_at, o.suspension_reason
         from memberships m join organizations o on o.id = m.org_id
        where m.user_id = $1 order by m.created_at`,
      [userId],
    );
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      slug: r.slug,
      plan: r.plan,
      role: r.role,
      suspended: r.suspended_at !== null,
      suspensionReason: r.suspended_at ? r.suspension_reason : null,
    }));
  }

  /** The getting-started checklist on the overview, worked out from what has happened in the workspace. */
  async setup(org: OrgContext, user: SessionUser) {
    const [row] = await this.db.query<{ setup: SetupFlags; name: string; renamed: boolean; invited: boolean }>(
      `select o.setup, o.name,
              exists (select 1 from audit_logs a where a.org_id = o.id and a.action = 'org.renamed') as renamed,
              exists (select 1 from invitations i where i.org_id = o.id)
                or (select count(*) from memberships m where m.org_id = o.id) > 1 as invited
         from organizations o where o.id = $1`,
      [org.id],
    );
    const flags = row.setup ?? {};
    const steps = {
      emailConfirmed: user.emailVerified,
      named: row.renamed || !/'s workspace$/i.test(row.name),
      invited: row.invited,
      planPicked: org.plan !== 'free' || !!flags.planReviewed,
      activityViewed: !!flags.activityViewed,
    };
    const done = Object.values(steps).filter(Boolean).length;
    const total = Object.keys(steps).length;
    return { steps, done, total, hidden: !!flags.hidden || done === total };
  }

  async markSetup(org: OrgContext, step: SetupStep) {
    const patch: SetupFlags = step === 'shown' ? { hidden: false } : { [step]: true };
    await this.db.query(`update organizations set setup = coalesce(setup, '{}'::jsonb) || $2::jsonb where id = $1`, [org.id, JSON.stringify(patch)]);
  }

  async overview(org: OrgContext, user?: SessionUser) {
    const [counts] = await this.db.query<{ members: number; pending: number }>(
      `select (select count(*) from memberships where org_id = $1) as members,
              (select count(*) from invitations where org_id = $1 and accepted_at is null
                 and revoked_at is null and expires_at > now()) as pending`,
      [org.id],
    );
    const billing = await this.billing.summary(org.id);
    return {
      ...org,
      suspensionReason: org.suspended ? await this.suspensionReason(org.id) : null,
      setup: user && org.role !== 'member' ? await this.setup(org, user) : null,
      members: Number(counts.members),
      pendingInvitations: Number(counts.pending),
      billing,
      // The activity log is for owners and admins, the same as the audit-logs route.
      recentActivity: org.role === 'member' ? [] : await this.audit.list(org.id, 8, undefined, auditWindowStart(org.plan)),
    };
  }

  async rename(org: OrgContext, user: SessionUser, name: string, ip?: string) {
    await this.db.transaction(async (tx) => {
      await tx.query('update organizations set name = $2 where id = $1', [org.id, name]);
      await this.audit.record({ orgId: org.id, actorUserId: user.id, action: 'org.renamed', target: name, metadata: { from: org.name }, ip }, tx);
    });
    return { id: org.id, name };
  }

  async members(orgId: string) {
    const rows = await this.db.query<{ user_id: string; name: string; email: string; role: Role; created_at: Date }>(
      `select m.user_id, u.name, u.email, m.role, m.created_at
         from memberships m join users u on u.id = m.user_id
        where m.org_id = $1
        order by case m.role when 'owner' then 0 when 'admin' then 1 else 2 end, u.name`,
      [orgId],
    );
    return rows.map((r) => ({ userId: r.user_id, name: r.name, email: r.email, role: r.role, joinedAt: r.created_at }));
  }

  /** Only owners change roles. The last owner can't be demoted, so a workspace is never left without one. */
  async changeRole(org: OrgContext, actor: SessionUser, userId: string, role: Role, ip?: string) {
    await this.db.transaction(async (tx) => {
      const target = await this.lockMember(tx, org.id, userId);
      if (target.role === role) return;
      if (target.role === 'owner') await this.assertAnotherOwner(tx, org.id, userId);
      await tx.query('update memberships set role = $3 where org_id = $1 and user_id = $2', [org.id, userId, role]);
      await this.audit.record(
        { orgId: org.id, actorUserId: actor.id, action: 'member.role_changed', target: target.email, metadata: { from: target.role, to: role }, ip },
        tx,
      );
    });
  }

  /**
   * Owners can remove anyone; admins can remove members; anyone can leave.
   * The last owner can neither leave nor be removed.
   */
  async removeMember(org: OrgContext, actor: SessionUser, userId: string, ip?: string) {
    await this.db.transaction(async (tx) => {
      const target = await this.lockMember(tx, org.id, userId);
      const self = userId === actor.id;
      if (!self) {
        if (org.role === 'member') throw new ForbiddenException('Only owners and admins can remove people');
        if (org.role === 'admin' && target.role !== 'member') throw new ForbiddenException('Admins can only remove members');
      }
      if (target.role === 'owner') await this.assertAnotherOwner(tx, org.id, userId);
      await tx.query('delete from memberships where org_id = $1 and user_id = $2', [org.id, userId]);
      await this.audit.record(
        { orgId: org.id, actorUserId: actor.id, action: self ? 'member.left' : 'member.removed', target: target.email, ip },
        tx,
      );
    });
  }

  /** The owner hands the workspace to another member and becomes an admin. */
  async transferOwnership(org: OrgContext, actor: SessionUser, userId: string, ip?: string) {
    if (userId === actor.id) throw new BadRequestException('Choose someone else to make the owner.');
    await this.db.transaction(async (tx) => {
      await this.lockMember(tx, org.id, actor.id);
      const target = await this.lockMember(tx, org.id, userId);
      await tx.query(`update memberships set role = 'owner' where org_id = $1 and user_id = $2`, [org.id, userId]);
      await tx.query(`update memberships set role = 'admin' where org_id = $1 and user_id = $2`, [org.id, actor.id]);
      await this.audit.record(
        { orgId: org.id, actorUserId: actor.id, action: 'org.ownership_transferred', target: target.email, metadata: { from: target.role }, ip },
        tx,
      );
    });
  }

  /**
   * Deletes the workspace for good: members, invitations, keys, webhooks and the activity log
   * go with it. The plan is cancelled first. The name must be typed to confirm.
   */
  async deleteWorkspace(org: OrgContext, confirmName: string) {
    if (confirmName.trim() !== org.name.trim()) {
      throw new BadRequestException({ message: 'Some fields need attention', fields: { confirmName: `Type ${org.name} exactly to confirm` } });
    }
    await this.billing.endForDeletion(org.id);
    await this.db.query('delete from organizations where id = $1', [org.id]);
  }

  /** Workspaces this person owns alone while others are still in them: these block deleting the account. */
  async soleOwnerships(userId: string) {
    return this.db.query<{ id: string; name: string; members: number }>(
      `select o.id, o.name, (select count(*) from memberships x where x.org_id = o.id) as members
         from memberships m join organizations o on o.id = m.org_id
        where m.user_id = $1 and m.role = 'owner'
          and not exists (select 1 from memberships y where y.org_id = o.id and y.role = 'owner' and y.user_id <> $1)`,
      [userId],
    );
  }

  private async suspensionReason(orgId: string) {
    const [row] = await this.db.query<{ suspension_reason: string | null }>('select suspension_reason from organizations where id = $1', [orgId]);
    return row?.suspension_reason ?? null;
  }

  private async lockMember(tx: Queryable, orgId: string, userId: string) {
    const [row] = await tx.query<{ role: Role; email: string }>(
      `select m.role, u.email from memberships m join users u on u.id = m.user_id
        where m.org_id = $1 and m.user_id = $2 for update of m`,
      [orgId, userId],
    );
    if (!row) throw new NotFoundException('That person is not in this workspace');
    return row;
  }

  private async assertAnotherOwner(tx: Queryable, orgId: string, userId: string) {
    // Lock every owner row so two owners can't demote each other at the same moment.
    const owners = await tx.query<{ user_id: string }>(
      `select user_id from memberships where org_id = $1 and role = 'owner' for update`,
      [orgId],
    );
    if (!owners.some((o) => o.user_id !== userId)) {
      throw new ConflictException('A workspace needs at least one owner. Make someone else an owner first.');
    }
  }
}
