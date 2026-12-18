import { ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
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
    const rows = await this.db.query<{ id: string; name: string; slug: string; plan: string; role: Role; suspended_at: Date | null }>(
      `select o.id, o.name, o.slug, o.plan, m.role, o.suspended_at
         from memberships m join organizations o on o.id = m.org_id
        where m.user_id = $1 order by m.created_at`,
      [userId],
    );
    return rows.map((r) => ({ id: r.id, name: r.name, slug: r.slug, plan: r.plan, role: r.role, suspended: r.suspended_at !== null }));
  }

  async overview(org: OrgContext) {
    const [counts] = await this.db.query<{ members: number; pending: number }>(
      `select (select count(*) from memberships where org_id = $1) as members,
              (select count(*) from invitations where org_id = $1 and accepted_at is null
                 and revoked_at is null and expires_at > now()) as pending`,
      [org.id],
    );
    const billing = await this.billing.summary(org.id);
    return {
      ...org,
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
