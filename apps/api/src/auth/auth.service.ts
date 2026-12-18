import { BadRequestException, ConflictException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { AppConfig, CONFIG } from '../config';
import { getDummyHash, hashPassword, randomToken, sha256, verifyPassword } from '../common/crypto';
import type { SessionUser } from '../common/request';
import { DB, Db, Queryable } from '../db/db';
import { MailService } from '../mail/mail.service';
import { resetPassword, verifyEmail } from '../mail/templates';
import { InvitationsService } from '../orgs/invitations.service';
import { OrgsService } from '../orgs/orgs.service';
import { SessionsService } from './sessions.service';

interface UserRow {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  email_verified_at: Date | null;
  is_platform_admin: boolean;
}

const TOKEN_HOURS = { verify: 24, reset: 1 } as const;

@Injectable()
export class AuthService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CONFIG) private readonly config: AppConfig,
    private readonly sessions: SessionsService,
    private readonly mail: MailService,
    private readonly orgs: OrgsService,
    private readonly invitations: InvitationsService,
  ) {}

  /**
   * Creates the account and signs it in. With an invitation token for the same email,
   * the person joins that workspace (and is verified by it); otherwise they get their own.
   */
  async signUp(input: { name: string; email: string; password: string; inviteToken?: string }, meta: { userAgent?: string; ip?: string }) {
    const passwordHash = await hashPassword(input.password);
    const user = await this.db.transaction(async (tx) => {
      const [existing] = await tx.query('select 1 from users where lower(email) = $1', [input.email]);
      if (existing) throw new ConflictException('An account with this email already exists. Sign in instead.');
      const [row] = await tx.query<UserRow>(
        `insert into users (email, name, password_hash, is_platform_admin) values ($1, $2, $3, $4)
         returning id, email, name, password_hash, email_verified_at, is_platform_admin`,
        [input.email, input.name, passwordHash, this.config.adminEmails.includes(input.email)],
      );
      const sessionUser = toSessionUser(row);
      if (input.inviteToken) {
        await this.invitations.accept(input.inviteToken, sessionUser, meta.ip, tx);
        sessionUser.emailVerified = true;
      } else {
        await this.orgs.create(row.id, `${firstName(input.name)}'s workspace`, tx, meta.ip);
      }
      return sessionUser;
    });
    if (!user.emailVerified) await this.sendVerification(user);
    const token = await this.sessions.create(user.id, meta);
    return { user, token };
  }

  /** Same answer and roughly the same time whether the email is unknown or the password is wrong. */
  async signIn(email: string, password: string, meta: { userAgent?: string; ip?: string }) {
    const [row] = await this.db.query<UserRow>(
      'select id, email, name, password_hash, email_verified_at, is_platform_admin from users where lower(email) = $1',
      [email],
    );
    const ok = await verifyPassword(password, row?.password_hash ?? (await getDummyHash()));
    if (!row || !ok) throw new UnauthorizedException('Email or password is incorrect');
    if (!row.is_platform_admin && this.config.adminEmails.includes(row.email.toLowerCase())) {
      await this.db.query('update users set is_platform_admin = true where id = $1', [row.id]);
      row.is_platform_admin = true;
    }
    const token = await this.sessions.create(row.id, meta);
    return { user: toSessionUser(row), token };
  }

  async me(user: SessionUser) {
    return { user, workspaces: await this.orgs.listForUser(user.id) };
  }

  async sendVerification(user: SessionUser) {
    if (user.emailVerified) throw new BadRequestException('Your email is already verified');
    const token = await this.issueToken(this.db, user.id, 'verify');
    await this.mail.send(user.email, verifyEmail(user.name, `${this.config.appUrl}/verify-email?token=${token}`));
  }

  async verifyEmail(token: string) {
    const userId = await this.useToken(token, 'verify');
    await this.db.query('update users set email_verified_at = coalesce(email_verified_at, now()) where id = $1', [userId]);
  }

  /** Always succeeds from the caller's view, so it can't be used to find out who has an account. */
  async forgotPassword(email: string) {
    const [row] = await this.db.query<{ id: string; name: string; email: string }>(
      'select id, name, email from users where lower(email) = $1',
      [email],
    );
    if (!row) return;
    const token = await this.issueToken(this.db, row.id, 'reset');
    await this.mail.send(row.email, resetPassword(row.name, `${this.config.appUrl}/reset-password?token=${token}`));
  }

  /** Sets the new password and signs out every session, including any an attacker held. */
  async resetPassword(token: string, password: string, meta: { userAgent?: string; ip?: string }) {
    const userId = await this.useToken(token, 'reset');
    await this.db.query(
      'update users set password_hash = $2, email_verified_at = coalesce(email_verified_at, now()) where id = $1',
      [userId, await hashPassword(password)],
    );
    await this.sessions.revokeAll(userId);
    const [row] = await this.db.query<UserRow>(
      'select id, email, name, password_hash, email_verified_at, is_platform_admin from users where id = $1',
      [userId],
    );
    return { user: toSessionUser(row), token: await this.sessions.create(userId, meta) };
  }

  /** Keeps the current session and signs out the others. */
  async changePassword(user: SessionUser, currentTokenHash: string, current: string, next: string) {
    const [row] = await this.db.query<{ password_hash: string }>('select password_hash from users where id = $1', [user.id]);
    if (!(await verifyPassword(current, row.password_hash))) throw new BadRequestException('Your current password is incorrect');
    await this.db.query('update users set password_hash = $2 where id = $1', [user.id, await hashPassword(next)]);
    await this.sessions.revokeAll(user.id, currentTokenHash);
  }

  async updateProfile(user: SessionUser, name: string) {
    await this.db.query('update users set name = $2 where id = $1', [user.id, name]);
    return { ...user, name };
  }

  private async issueToken(q: Queryable, userId: string, purpose: 'verify' | 'reset') {
    const token = randomToken();
    // Older unused links of the same kind stop working.
    await q.query('update email_tokens set used_at = now() where user_id = $1 and purpose = $2 and used_at is null', [userId, purpose]);
    await q.query(
      `insert into email_tokens (user_id, purpose, token_hash, expires_at)
       values ($1, $2, $3, now() + make_interval(hours => $4))`,
      [userId, purpose, sha256(token), TOKEN_HOURS[purpose]],
    );
    return token;
  }

  private async useToken(token: string, purpose: 'verify' | 'reset'): Promise<string> {
    const [row] = await this.db.query<{ user_id: string }>(
      `update email_tokens set used_at = now()
        where token_hash = $1 and purpose = $2 and used_at is null and expires_at > now()
        returning user_id`,
      [sha256(token), purpose],
    );
    if (!row) throw new BadRequestException('This link has expired or was already used. Ask for a new one.');
    return row.user_id;
  }
}

function toSessionUser(row: UserRow): SessionUser {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    emailVerified: row.email_verified_at !== null,
    isPlatformAdmin: row.is_platform_admin,
  };
}

function firstName(name: string) {
  return name.trim().split(/\s+/)[0] || 'My';
}
