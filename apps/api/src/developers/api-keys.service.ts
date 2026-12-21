import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { AppConfig, CONFIG } from '../config';
import { randomToken, sha256 } from '../common/crypto';
import type { OrgContext, SessionUser } from '../common/request';
import { DB, Db } from '../db/db';

export interface ApiKeyOrg {
  id: string;
  name: string;
  slug: string;
  plan: string;
  keyId: string;
}

/**
 * Workspace API keys. The full key is shown once when it is made; only its hash is kept,
 * plus the last four characters so people can tell keys apart.
 */
@Injectable()
export class ApiKeysService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CONFIG) private readonly config: AppConfig,
    private readonly audit: AuditService,
  ) {}

  /** ks_live_ on a production server, ks_test_ everywhere else. */
  get prefix() {
    return this.config.isProd ? 'ks_live_' : 'ks_test_';
  }

  async list(orgId: string) {
    const rows = await this.db.query<{
      id: string;
      name: string;
      prefix: string;
      last_four: string;
      last_used_at: Date | null;
      created_at: Date;
      creator: string | null;
    }>(
      `select k.id, k.name, k.prefix, k.last_four, k.last_used_at, k.created_at, u.name as creator
         from api_keys k left join users u on u.id = k.created_by
        where k.org_id = $1 and k.revoked_at is null order by k.created_at desc`,
      [orgId],
    );
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      hint: `${r.prefix}••••${r.last_four}`,
      lastUsedAt: r.last_used_at,
      createdAt: r.created_at,
      createdBy: r.creator,
    }));
  }

  async create(org: OrgContext, actor: SessionUser, name: string, ip?: string) {
    const key = `${this.prefix}${randomToken()}`;
    const [row] = await this.db.query<{ id: string; created_at: Date }>(
      `insert into api_keys (org_id, name, prefix, last_four, key_hash, created_by) values ($1, $2, $3, $4, $5, $6) returning id, created_at`,
      [org.id, name, this.prefix, key.slice(-4), sha256(key), actor.id],
    );
    await this.audit.record({ orgId: org.id, actorUserId: actor.id, action: 'apikey.created', target: name, ip });
    return { id: row.id, name, key, hint: `${this.prefix}••••${key.slice(-4)}`, createdAt: row.created_at };
  }

  async revoke(org: OrgContext, actor: SessionUser, id: string, ip?: string) {
    const [row] = await this.db.query<{ name: string }>(
      'update api_keys set revoked_at = now() where id = $1 and org_id = $2 and revoked_at is null returning name',
      [id, org.id],
    );
    if (!row) throw new NotFoundException('API key not found');
    await this.audit.record({ orgId: org.id, actorUserId: actor.id, action: 'apikey.revoked', target: row.name, ip });
  }

  /** The workspace behind a key, or null. Notes when it was last used, at most once a minute. */
  async resolve(key: string): Promise<(ApiKeyOrg & { suspended: boolean }) | null> {
    if (!/^ks_(live|test)_[A-Za-z0-9_-]{20,}$/.test(key)) return null;
    const [row] = await this.db.query<{ key_id: string; id: string; name: string; slug: string; plan: string; suspended_at: Date | null; last_used_at: Date | null }>(
      `select k.id as key_id, k.last_used_at, o.id, o.name, o.slug, o.plan, o.suspended_at
         from api_keys k join organizations o on o.id = k.org_id
        where k.key_hash = $1 and k.revoked_at is null`,
      [sha256(key)],
    );
    if (!row) return null;
    if (!row.last_used_at || Date.now() - new Date(row.last_used_at).getTime() > 60_000) {
      await this.db.query('update api_keys set last_used_at = now() where id = $1', [row.key_id]);
    }
    return { id: row.id, name: row.name, slug: row.slug, plan: row.plan, keyId: row.key_id, suspended: row.suspended_at !== null };
  }
}
