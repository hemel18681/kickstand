import { Inject, Injectable } from '@nestjs/common';
import { AppConfig, CONFIG } from '../config';
import { randomToken, sha256 } from '../common/crypto';
import type { SessionUser } from '../common/request';
import { DB, Db } from '../db/db';

interface SessionRow {
  session_id: string;
  expires_at: Date;
  last_seen_at: Date;
  id: string;
  email: string;
  name: string;
  email_verified_at: Date | null;
  is_platform_admin: boolean;
  totp_enabled_at: Date | null;
  avatar_url: string | null;
}

const DAY = 24 * 60 * 60 * 1000;
const TOUCH_EVERY = 60 * 60 * 1000;

@Injectable()
export class SessionsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  /** Creates a session and returns the raw token for the cookie. Only its hash is stored. */
  async create(userId: string, meta: { userAgent?: string; ip?: string }): Promise<string> {
    const token = randomToken();
    await this.db.query(
      `insert into sessions (user_id, token_hash, expires_at, user_agent, ip) values ($1, $2, $3, $4, $5)`,
      [userId, sha256(token), this.expiry(), meta.userAgent?.slice(0, 300) ?? null, meta.ip ?? null],
    );
    return token;
  }

  /** Looks up a cookie token. Slides the expiry forward at most once an hour to keep writes low. */
  async resolve(token: string): Promise<{ user: SessionUser; tokenHash: string } | null> {
    const tokenHash = sha256(token);
    const [row] = await this.db.query<SessionRow>(
      `select s.id as session_id, s.expires_at, s.last_seen_at,
              u.id, u.email, u.name, u.email_verified_at, u.is_platform_admin, u.totp_enabled_at, u.avatar_url
         from sessions s join users u on u.id = s.user_id
        where s.token_hash = $1`,
      [tokenHash],
    );
    if (!row) return null;
    if (new Date(row.expires_at).getTime() <= Date.now()) {
      await this.db.query('delete from sessions where id = $1', [row.session_id]);
      return null;
    }
    if (Date.now() - new Date(row.last_seen_at).getTime() > TOUCH_EVERY) {
      await this.db.query('update sessions set last_seen_at = now(), expires_at = $2 where id = $1', [
        row.session_id,
        this.expiry(),
      ]);
    }
    return {
      tokenHash,
      user: {
        id: row.id,
        email: row.email,
        name: row.name,
        emailVerified: row.email_verified_at !== null,
        isPlatformAdmin: row.is_platform_admin,
        twoFactorEnabled: row.totp_enabled_at !== null,
        avatarUrl: row.avatar_url,
      },
    };
  }

  /** Where this person is signed in, newest activity first. */
  async list(userId: string, currentTokenHash?: string) {
    const rows = await this.db.query<{ id: string; token_hash: string; user_agent: string | null; ip: string | null; last_seen_at: Date; created_at: Date }>(
      `select id, token_hash, user_agent, ip, last_seen_at, created_at from sessions
        where user_id = $1 and expires_at > now() order by last_seen_at desc limit 50`,
      [userId],
    );
    return rows.map((r) => ({
      id: r.id,
      userAgent: r.user_agent,
      ip: r.ip,
      lastSeenAt: r.last_seen_at,
      createdAt: r.created_at,
      current: r.token_hash === currentTokenHash,
    }));
  }

  /** Signs out one of the person's own sessions. Returns false if it isn't theirs. */
  async revokeById(userId: string, sessionId: string): Promise<boolean> {
    const rows = await this.db.query('delete from sessions where id = $1 and user_id = $2 returning id', [sessionId, userId]);
    return rows.length > 0;
  }

  async revoke(tokenHash: string) {
    await this.db.query('delete from sessions where token_hash = $1', [tokenHash]);
  }

  /** Signs a user out everywhere, optionally keeping the current session. */
  async revokeAll(userId: string, exceptTokenHash?: string) {
    await this.db.query('delete from sessions where user_id = $1 and token_hash <> coalesce($2, \'\')', [
      userId,
      exceptTokenHash ?? null,
    ]);
  }

  cookieOptions() {
    return {
      httpOnly: true,
      sameSite: 'lax' as const,
      secure: this.config.session.secure,
      path: '/',
      maxAge: this.config.session.ttlDays * DAY,
    };
  }

  private expiry() {
    return new Date(Date.now() + this.config.session.ttlDays * DAY);
  }
}
