import { BadRequestException, Inject, Injectable, Logger, NotFoundException, OnApplicationShutdown, OnModuleInit } from '@nestjs/common';
import { createHmac } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { AuditService } from '../audit/audit.service';
import { AppConfig, CONFIG } from '../config';
import { randomToken } from '../common/crypto';
import type { OrgContext, SessionUser } from '../common/request';
import { DB, Db } from '../db/db';

/** Events a webhook can ask for. They are the activity log's own actions. */
export const WEBHOOK_EVENTS = [
  'member.invited',
  'member.joined',
  'member.role_changed',
  'member.removed',
  'member.left',
  'invitation.revoked',
  'billing.plan_changed',
  'billing.cancel_scheduled',
  'billing.resumed',
  'org.renamed',
  'org.ownership_transferred',
] as const;

const TIMEOUT_MS = 5_000;
const POLL_MS = 3_000;
const STALE_MS = 15 * 60_000;

interface HookRow {
  id: string;
  org_id: string;
  url: string;
  secret: string;
  events: string[];
  created_at: Date;
}

/**
 * Outgoing webhooks. Each change in the activity log is offered to the workspace's endpoints
 * after its transaction commits: a small loop reads new log entries every few seconds, so an
 * event is never sent for a change that was rolled back.
 */
@Injectable()
export class WebhooksService implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger('Webhooks');
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CONFIG) private readonly config: AppConfig,
    private readonly audit: AuditService,
  ) {}

  onModuleInit() {
    // Tests call deliverPending() themselves, so nothing runs in the background there.
    if (this.config.env !== 'test') this.timer = setInterval(() => void this.deliverPending(), POLL_MS);
  }

  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  async list(orgId: string) {
    const hooks = await this.db.query<HookRow>('select * from webhooks where org_id = $1 order by created_at', [orgId]);
    const result: unknown[] = [];
    for (const h of hooks) {
      const deliveries = await this.db.query<{ id: string; event: string; status_code: number | null; ok: boolean; error: string | null; duration_ms: number; created_at: Date }>(
        'select id, event, status_code, ok, error, duration_ms, created_at from webhook_deliveries where webhook_id = $1 order by created_at desc limit 10',
        [h.id],
      );
      result.push({
        id: h.id,
        url: h.url,
        events: h.events,
        secret: h.secret,
        createdAt: h.created_at,
        deliveries: deliveries.map((d) => ({
          id: d.id,
          event: d.event,
          statusCode: d.status_code,
          ok: d.ok,
          error: d.error,
          durationMs: d.duration_ms,
          createdAt: d.created_at,
        })),
      });
    }
    return result;
  }

  async create(org: OrgContext, actor: SessionUser, url: string, events: string[], ip?: string) {
    await this.checkUrl(url);
    const secret = `whsec_${randomToken()}`;
    const [row] = await this.db.query<{ id: string }>(
      'insert into webhooks (org_id, url, secret, events, created_by) values ($1, $2, $3, $4, $5) returning id',
      [org.id, url, secret, JSON.stringify(events), actor.id],
    );
    await this.audit.record({ orgId: org.id, actorUserId: actor.id, action: 'webhook.created', target: url, metadata: { events }, ip });
    return { id: row.id, url, events, secret };
  }

  async update(org: OrgContext, actor: SessionUser, id: string, url: string, events: string[], ip?: string) {
    await this.checkUrl(url);
    const rows = await this.db.query('update webhooks set url = $3, events = $4 where id = $1 and org_id = $2 returning id', [
      id,
      org.id,
      url,
      JSON.stringify(events),
    ]);
    if (!rows.length) throw new NotFoundException('Webhook not found');
    await this.audit.record({ orgId: org.id, actorUserId: actor.id, action: 'webhook.updated', target: url, metadata: { events }, ip });
  }

  async remove(org: OrgContext, actor: SessionUser, id: string, ip?: string) {
    const [row] = await this.db.query<{ url: string }>('delete from webhooks where id = $1 and org_id = $2 returning url', [id, org.id]);
    if (!row) throw new NotFoundException('Webhook not found');
    await this.audit.record({ orgId: org.id, actorUserId: actor.id, action: 'webhook.deleted', target: row.url, ip });
  }

  /** Sends a "ping" event now and returns how the endpoint answered. */
  async sendTest(org: OrgContext, id: string) {
    const [hook] = await this.db.query<HookRow>('select * from webhooks where id = $1 and org_id = $2', [id, org.id]);
    if (!hook) throw new NotFoundException('Webhook not found');
    return this.deliver(hook, {
      id: `evt_test_${Date.now()}`,
      type: 'ping',
      createdAt: new Date().toISOString(),
      workspace: { id: org.id, name: org.name },
      data: { message: 'This is a test event from Kickstand.' },
    });
  }

  /** Offers recent, committed log entries to the endpoints that asked for them. Safe to call at any time. */
  async deliverPending() {
    if (this.running) return;
    this.running = true;
    try {
      const entries = await this.db.query<{
        id: string;
        org_id: string | null;
        org_name: string;
        action: string;
        target: string | null;
        metadata: Record<string, unknown>;
        created_at: Date;
        actor_name: string | null;
        actor_email: string | null;
      }>(
        `update audit_logs a set webhooks_sent_at = now()
          where a.id in (
              select l.id from audit_logs l
               where l.webhooks_sent_at is null
               order by l.created_at limit 200
               for update skip locked)
          returning a.id, a.org_id, (select name from organizations where id = a.org_id) as org_name, a.action, a.target, a.metadata, a.created_at,
                    (select name from users where id = a.actor_user_id) as actor_name,
                    (select email from users where id = a.actor_user_id) as actor_email`,
      );
      const hooksByOrg = new Map<string, HookRow[]>();
      for (const e of entries) {
        if (!e.org_id) continue;
        // Entries that waited too long (the server was down) are marked as handled but not sent late.
        if (Date.now() - new Date(e.created_at).getTime() > STALE_MS) continue;
        if (!hooksByOrg.has(e.org_id)) {
          hooksByOrg.set(e.org_id, await this.db.query<HookRow>('select * from webhooks where org_id = $1', [e.org_id]));
        }
        for (const hook of hooksByOrg.get(e.org_id)!) {
          if (new Date(hook.created_at) > new Date(e.created_at)) continue;
          const wanted = hook.events.length ? hook.events : (WEBHOOK_EVENTS as readonly string[]);
          if (!wanted.includes(e.action)) continue;
          await this.deliver(hook, {
            id: `evt_${e.id}`,
            type: e.action,
            createdAt: new Date(e.created_at).toISOString(),
            workspace: { id: e.org_id, name: e.org_name },
            data: { target: e.target, details: e.metadata, actor: e.actor_email ? { name: e.actor_name, email: e.actor_email } : null },
          });
        }
      }
    } catch (err) {
      this.logger.error(err instanceof Error ? err.message : String(err));
    } finally {
      this.running = false;
    }
  }

  /**
   * POSTs the event as JSON with a signature header:
   *   Kickstand-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256 of "t.body" with the endpoint's secret>
   */
  private async deliver(hook: HookRow, event: Record<string, unknown> & { type: string }) {
    const body = JSON.stringify(event);
    const t = Math.floor(Date.now() / 1000);
    const signature = createHmac('sha256', hook.secret).update(`${t}.${body}`).digest('hex');
    const started = Date.now();
    let status: number | null = null;
    let error: string | null = null;
    try {
      await this.checkUrl(hook.url);
      const res = await fetch(hook.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'User-Agent': 'Kickstand-Webhooks/1', 'Kickstand-Signature': `t=${t},v1=${signature}` },
        body,
        redirect: 'manual',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      status = res.status;
      if (!res.ok) error = `Answered ${res.status}`;
    } catch (err) {
      error = deliveryError(err);
    }
    const ok = error === null;
    const duration = Date.now() - started;
    await this.db.query(
      'insert into webhook_deliveries (webhook_id, event, status_code, ok, error, duration_ms) values ($1, $2, $3, $4, $5, $6)',
      [hook.id, event.type, status, ok, error?.slice(0, 300) ?? null, duration],
    );
    return { ok, statusCode: status, error, durationMs: duration };
  }

  /**
   * On a production server, endpoints must be https and must not point into a private network
   * (localhost, 10.x, 192.168.x, the cloud metadata address...), so a webhook can't be used to
   * reach the server's own neighbours. Development allows http://localhost for testing.
   */
  async checkUrl(raw: string) {
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      throw fieldError('Enter a full address, like https://example.com/hooks');
    }
    if (!['https:', 'http:'].includes(url.protocol)) throw fieldError('Use an https:// address');
    if (!this.config.isProd) return;
    if (url.protocol !== 'https:') throw fieldError('Use an https:// address');
    const host = url.hostname.replace(/^\[|\]$/g, '');
    const addresses = isIP(host) ? [host] : (await lookup(host, { all: true }).catch(() => [])).map((a) => a.address);
    if (!addresses.length) throw fieldError("That address doesn't resolve");
    if (addresses.some(isPrivateAddress)) throw fieldError('That address points into a private network');
  }
}

function fieldError(message: string) {
  return new BadRequestException({ message: 'Some fields need attention', fields: { url: message } });
}

/**
 * A failed delivery in words a developer can act on. Node's fetch only says "fetch failed";
 * the real reason (connection refused, unknown host...) is in its cause.
 */
export function deliveryError(err: unknown): string {
  if (!(err instanceof Error)) return String(err);
  if (err.name === 'TimeoutError') return `No answer within ${TIMEOUT_MS / 1000} seconds`;
  const code = (err.cause as { code?: string } | undefined)?.code;
  switch (code) {
    case 'ECONNREFUSED':
      return 'Nothing is listening at that address';
    case 'ENOTFOUND':
    case 'EAI_AGAIN':
      return "That host name couldn't be found";
    case 'ECONNRESET':
      return 'The connection was closed before an answer came';
    case 'CERT_HAS_EXPIRED':
    case 'DEPTH_ZERO_SELF_SIGNED_CERT':
    case 'SELF_SIGNED_CERT_IN_CHAIN':
    case 'UNABLE_TO_VERIFY_LEAF_SIGNATURE':
      return "The address's HTTPS certificate isn't trusted";
    default:
      return err.message === 'fetch failed' ? `Couldn't connect${code ? ` (${code})` : ''}` : err.message;
  }
}

/** Loopback, private, link-local and other addresses that are not on the public internet. */
export function isPrivateAddress(address: string): boolean {
  const a = address.toLowerCase();
  if (isIP(a) === 4) {
    const [x, y] = a.split('.').map(Number);
    return (
      x === 0 || x === 10 || x === 127 || (x === 100 && y >= 64 && y <= 127) || (x === 169 && y === 254) ||
      (x === 172 && y >= 16 && y <= 31) || (x === 192 && y === 168) || x >= 224
    );
  }
  if (a.startsWith('::ffff:')) return isPrivateAddress(a.slice(7));
  return a === '::' || a === '::1' || a.startsWith('fc') || a.startsWith('fd') || a.startsWith('fe80');
}
