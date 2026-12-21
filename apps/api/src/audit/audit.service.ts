import { Inject, Injectable } from '@nestjs/common';
import { DB, Db, Queryable } from '../db/db';

export type AuditAction =
  | 'org.created'
  | 'org.renamed'
  | 'org.ownership_transferred'
  | 'member.invited'
  | 'invitation.revoked'
  | 'invitation.resent'
  | 'member.joined'
  | 'member.role_changed'
  | 'member.removed'
  | 'member.left'
  | 'billing.checkout_started'
  | 'billing.plan_changed'
  | 'billing.cancel_scheduled'
  | 'billing.resumed'
  | 'apikey.created'
  | 'apikey.revoked'
  | 'webhook.created'
  | 'webhook.updated'
  | 'webhook.deleted'
  | 'admin.org_suspended'
  | 'admin.org_unsuspended';

/** The groups the activity filter offers, by action prefix. */
export const AUDIT_GROUPS = {
  people: ['member.', 'invitation.'],
  billing: ['billing.'],
  workspace: ['org.', 'admin.'],
  developers: ['apikey.', 'webhook.'],
} as const;
export type AuditGroup = keyof typeof AUDIT_GROUPS;

export interface AuditEntry {
  orgId: string;
  actorUserId: string | null;
  action: AuditAction;
  target?: string;
  metadata?: Record<string, unknown>;
  ip?: string;
}

export interface AuditQuery {
  limit: number;
  before?: Date;
  /** The oldest entry the plan may show. */
  since?: Date;
  group?: AuditGroup;
  actorId?: string;
  /** Matches the target, or the actor's name or email. */
  q?: string;
}

interface AuditRow {
  id: string;
  action: string;
  target: string | null;
  metadata: Record<string, unknown>;
  created_at: Date;
  actor_id: string | null;
  actor_name: string | null;
  actor_email: string | null;
  target_name: string | null;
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
    return this.search(orgId, { limit, before, since });
  }

  async search(orgId: string, query: AuditQuery) {
    // Sent as one comma-separated string, e.g. 'member.,invitation.'
    const prefixes = query.group ? AUDIT_GROUPS[query.group].join(',') : null;
    const q = query.q?.trim().toLowerCase().replace(/[\\%_]/g, '\\$&') || null;
    const rows = await this.db.query<AuditRow>(
      `select a.id, a.action, a.target, a.metadata, a.created_at,
              u.id as actor_id, u.name as actor_name, u.email as actor_email,
              t.name as target_name
         from audit_logs a
         left join users u on u.id = a.actor_user_id
         left join users t on a.target like '%@%' and lower(t.email) = lower(a.target)
        where a.org_id = $1
          and ($2::timestamptz is null or a.created_at < $2)
          and ($4::timestamptz is null or a.created_at >= $4)
          and ($5::text is null or (',' || $5 || ',') like '%,' || split_part(a.action, '.', 1) || '.,%')
          and ($6::uuid is null or a.actor_user_id = $6)
          and ($7::text is null or lower(coalesce(a.target, '')) like '%' || $7 || '%'
               or lower(coalesce(u.name, '')) like '%' || $7 || '%' or lower(coalesce(u.email, '')) like '%' || $7 || '%'
               or lower(coalesce(t.name, '')) like '%' || $7 || '%')
        order by a.created_at desc
        limit $3`,
      [orgId, query.before ?? null, query.limit, query.since ?? null, prefixes, query.actorId ?? null, q],
    );
    return rows.map((r) => ({
      id: r.id,
      action: r.action,
      target: r.target,
      targetName: r.target_name,
      metadata: r.metadata,
      createdAt: r.created_at,
      actor: r.actor_email ? { id: r.actor_id, name: r.actor_name, email: r.actor_email } : null,
    }));
  }
}

/** Free workspaces see this many days of their audit log; paid plans see all of it. */
export const FREE_AUDIT_DAYS = 30;

/** The oldest entry a workspace on this plan may see, or undefined for no limit. */
export function auditWindowStart(plan: string, now = Date.now()): Date | undefined {
  return plan === 'free' ? new Date(now - FREE_AUDIT_DAYS * 24 * 60 * 60 * 1000) : undefined;
}

/** One CSV cell. Cells that a spreadsheet would run as a formula get a leading quote. */
export function csvCell(value: unknown): string {
  let s = value === null || value === undefined ? '' : value instanceof Date ? value.toISOString() : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: unknown[][]): string {
  return rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
