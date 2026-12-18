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
              u.id, u.email, u.name, u.email_verified_at, u.is_platform_admin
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
      },
    };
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
