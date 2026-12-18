import { Inject, Injectable } from '@nestjs/common';
import { DB, Db, Queryable } from '../db/db';

export type AuditAction =
  | 'org.created'
  | 'org.renamed'
  | 'member.invited'
  | 'invitation.revoked'
  | 'member.joined'
  | 'member.role_changed'
  | 'member.removed'
  | 'member.left'
  | 'billing.checkout_started'
  | 'billing.plan_changed'
  | 'admin.org_suspended'
  | 'admin.org_unsuspended';

export interface AuditEntry {
  orgId: string;
  actorUserId: string | null;
  action: AuditAction;
  target?: string;
  metadata?: Record<string, unknown>;
  ip?: string;
}

/** Append-only record of who did what. Pass a transaction to keep the entry with its change. */
@Injectable()
export class AuditService {
  constructor(@Inject(DB) private readonly db: Db) {}

  async record(entry: AuditEntry, tx: Queryable = this.db) {
    await tx.query(
      `insert into audit_logs (org_id, actor_user_id, action, target, metadata, ip) values ($1, $2, $3, $4, $5, $6)`,
      [entry.orgId, entry.actorUserId, entry.action, entry.target ?? null, JSON.stringify(entry.metadata ?? {}), entry.ip ?? null],
    );
  }

  /** Newest first. `since` limits how far back the log goes (the Free plan shows 30 days). */
  async list(orgId: string, limit: number, before?: Date, since?: Date) {
    const rows = await this.db.query<{
      id: string;
      action: string;
      target: string | null;
      metadata: Record<string, unknown>;
      created_at: Date;
      actor_name: string | null;
      actor_email: string | null;
    }>(
      `select a.id, a.action, a.target, a.metadata, a.created_at, u.name as actor_name, u.email as actor_email
         from audit_logs a left join users u on u.id = a.actor_user_id
        where a.org_id = $1 and ($2::timestamptz is null or a.created_at < $2)
          and ($4::timestamptz is null or a.created_at >= $4)
        order by a.created_at desc
        limit $3`,
      [orgId, before ?? null, limit, since ?? null],
    );
    return rows.map((r) => ({
      id: r.id,
      action: r.action,
      target: r.target,
      metadata: r.metadata,
      createdAt: r.created_at,
      actor: r.actor_email ? { name: r.actor_name, email: r.actor_email } : null,
    }));
  }
}

/** Free workspaces see this many days of their audit log; paid plans see all of it. */
export const FREE_AUDIT_DAYS = 30;

/** The oldest entry a workspace on this plan may see, or undefined for no limit. */
export function auditWindowStart(plan: string, now = Date.now()): Date | undefined {
  return plan === 'free' ? new Date(now - FREE_AUDIT_DAYS * 24 * 60 * 60 * 1000) : undefined;
}
