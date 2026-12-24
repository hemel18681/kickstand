import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { AppConfig, CONFIG } from '../config';
import { getDummyHash, hashPassword, randomToken, sha256, verifyPassword } from '../common/crypto';
import { newRecoveryCodes, newTotpSecret, normalizeRecoveryCode, otpauthUrl, verifyTotp } from '../common/totp';
import { BillingService } from '../billing/billing.service';
import { DEMO_PEOPLE } from '../demo';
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
  totp_enabled_at: Date | null;
  avatar_url: string | null;
}

const USER_COLUMNS = 'id, email, name, password_hash, email_verified_at, is_platform_admin, totp_enabled_at, avatar_url';
const CHALLENGE_MINUTES = 10;
const CHALLENGE_ATTEMPTS = 5;

export type SignInResult =
  | { kind: 'signed-in'; user: SessionUser; token: string }
  | { kind: 'two-factor'; ticket: string };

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
    private readonly billing: BillingService,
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
         returning ${USER_COLUMNS}`,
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

  /**
   * Same answer and roughly the same time whether the email is unknown or the password is wrong.
   * With two-step sign-in on, a right password only earns a short-lived ticket for the code step.
   */
  async signIn(email: string, password: string, meta: { userAgent?: string; ip?: string }): Promise<SignInResult> {
    const [row] = await this.db.query<UserRow>(`select ${USER_COLUMNS} from users where lower(email) = $1`, [email]);
    const ok = await verifyPassword(password, row?.password_hash ?? (await getDummyHash()));
    if (!row || !ok) throw new UnauthorizedException('Email or password is incorrect');
    if (!row.is_platform_admin && this.config.adminEmails.includes(row.email.toLowerCase())) {
      await this.db.query('update users set is_platform_admin = true where id = $1', [row.id]);
      row.is_platform_admin = true;
    }
    if (row.totp_enabled_at) {
      const ticket = randomToken();
      await this.db.query('delete from login_challenges where expires_at < now()');
      await this.db.query(
        `insert into login_challenges (user_id, ticket_hash, expires_at) values ($1, $2, now() + make_interval(mins => $3))`,
        [row.id, sha256(ticket), CHALLENGE_MINUTES],
      );
      return { kind: 'two-factor', ticket };
    }
    const token = await this.sessions.create(row.id, meta);
    return { kind: 'signed-in', user: toSessionUser(row), token };
  }

  /** The second step: a code from the authenticator app, or one of the recovery codes. */
  async signInSecondStep(ticket: string, code: string, meta: { userAgent?: string; ip?: string }) {
    const [challenge] = await this.db.query<{ id: string; user_id: string; attempts: number }>(
      `update login_challenges set attempts = attempts + 1
        where ticket_hash = $1 and expires_at > now() returning id, user_id, attempts`,
      [sha256(ticket)],
    );
    if (!challenge || challenge.attempts > CHALLENGE_ATTEMPTS) {
      if (challenge) await this.db.query('delete from login_challenges where id = $1', [challenge.id]);
      throw new UnauthorizedException('This sign-in has expired. Enter your email and password again.');
    }
    const [row] = await this.db.query<UserRow & { totp_secret: string | null }>(
      `select ${USER_COLUMNS}, totp_secret from users where id = $1`,
      [challenge.user_id],
    );
    const ok = row?.totp_secret && (verifyTotp(row.totp_secret, code) || (await this.useRecoveryCode(row.id, code)));
    if (!ok) throw new UnauthorizedException('That code is not right. Check the app and try again.');
    await this.db.query('delete from login_challenges where id = $1', [challenge.id]);
    const token = await this.sessions.create(row.id, meta);
    return { user: toSessionUser(row), token };
  }

  /** Hosted demo only: signs in as one of the seeded people, without a password. */
  async demoSignIn(email: string, meta: { userAgent?: string; ip?: string }) {
    if (!this.config.publicDemo) throw new NotFoundException();
    if (!DEMO_PEOPLE.some((p) => p.email === email)) throw new NotFoundException('That demo person does not exist');
    const [row] = await this.db.query<UserRow>(`select ${USER_COLUMNS} from users where lower(email) = $1`, [email]);
    if (!row) throw new NotFoundException('The demo data is not loaded. Run the seed script.');
    const token = await this.sessions.create(row.id, meta);
    return { user: toSessionUser(row), token };
  }

  /** Step 1 of turning on two-step sign-in: a new secret for the app. Not active until a code is confirmed. */
  async startTwoFactor(user: SessionUser) {
    if (user.twoFactorEnabled) throw new ConflictException('Two-step sign-in is already on.');
    const secret = newTotpSecret();
    await this.db.query('update users set totp_secret = $2 where id = $1 and totp_enabled_at is null', [user.id, secret]);
    return { secret, otpauthUrl: otpauthUrl(secret, user.email) };
  }

  /** Step 2: the first code proves the app is set up. Returns the recovery codes, shown once. */
  async enableTwoFactor(user: SessionUser, code: string) {
    const [row] = await this.db.query<{ totp_secret: string | null; totp_enabled_at: Date | null }>(
      'select totp_secret, totp_enabled_at from users where id = $1',
      [user.id],
    );
    if (row.totp_enabled_at) throw new ConflictException('Two-step sign-in is already on.');
    if (!row.totp_secret) throw new BadRequestException('Start again: press "Set up" to get a new code.');
    if (!verifyTotp(row.totp_secret, code)) {
      throw new BadRequestException({ message: 'Some fields need attention', fields: { code: "That code doesn't match. Use the newest one the app shows." } });
    }
    await this.db.query('update users set totp_enabled_at = now() where id = $1', [user.id]);
    return { recoveryCodes: await this.replaceRecoveryCodes(user.id) };
  }

  async disableTwoFactor(user: SessionUser, password: string) {
    await this.checkPassword(user.id, password);
    await this.db.query('update users set totp_secret = null, totp_enabled_at = null where id = $1', [user.id]);
    await this.db.query('delete from recovery_codes where user_id = $1', [user.id]);
  }

  async newRecoveryCodes(user: SessionUser, password: string) {
    if (!user.twoFactorEnabled) throw new BadRequestException('Turn on two-step sign-in first.');
    await this.checkPassword(user.id, password);
    return { recoveryCodes: await this.replaceRecoveryCodes(user.id) };
  }

  async recoveryCodesLeft(userId: string) {
    const [row] = await this.db.query<{ n: number }>('select count(*) as n from recovery_codes where user_id = $1 and used_at is null', [userId]);
    return Number(row.n);
  }

  /**
   * Deletes the account. Workspaces this person owns alone with nobody else in them go too;
   * one with other people in it must be handed to someone first.
   */
  async deleteAccount(user: SessionUser, password: string) {
    await this.checkPassword(user.id, password);
    const owned = await this.orgs.soleOwnerships(user.id);
    const shared = owned.filter((o) => Number(o.members) > 1);
    if (shared.length) {
      throw new ConflictException(
        `You're the only owner of ${shared.map((o) => o.name).join(', ')}. Make someone else the owner, or delete ${shared.length === 1 ? 'it' : 'them'}, first.`,
      );
    }
    for (const org of owned) {
      await this.billing.endForDeletion(org.id);
      await this.db.query('delete from organizations where id = $1', [org.id]);
    }
    await this.db.query('delete from users where id = $1', [user.id]);
  }

  private async checkPassword(userId: string, password: string) {
    const [row] = await this.db.query<{ password_hash: string }>('select password_hash from users where id = $1', [userId]);
    if (!row || !(await verifyPassword(password, row.password_hash))) {
      throw new BadRequestException({ message: 'Some fields need attention', fields: { password: 'Your password is incorrect' } });
    }
  }

  private async replaceRecoveryCodes(userId: string) {
    const codes = newRecoveryCodes();
    await this.db.transaction(async (tx) => {
      await tx.query('delete from recovery_codes where user_id = $1', [userId]);
      for (const code of codes) {
        await tx.query('insert into recovery_codes (user_id, code_hash) values ($1, $2)', [userId, sha256(normalizeRecoveryCode(code))]);
      }
    });
    return codes;
  }

  private async useRecoveryCode(userId: string, code: string) {
    const clean = normalizeRecoveryCode(code);
    if (clean.length !== 8) return false;
    const rows = await this.db.query(
      'update recovery_codes set used_at = now() where user_id = $1 and code_hash = $2 and used_at is null returning id',
      [userId, sha256(clean)],
    );
    return rows.length > 0;
  }

  async me(user: SessionUser) {
    return {
      user,
      workspaces: await this.orgs.listForUser(user.id),
      recoveryCodesLeft: user.twoFactorEnabled ? await this.recoveryCodesLeft(user.id) : null,
    };
  }

  /** Sends a new confirmation link. Someone already confirmed gets no email, and is told so. */
  async sendVerification(user: SessionUser): Promise<{ alreadyVerified: boolean }> {
    if (user.emailVerified) return { alreadyVerified: true };
    const token = await this.issueToken(this.db, user.id, 'verify');
    await this.mail.send(user.email, verifyEmail(user.name, `${this.config.appUrl}/verify-email?token=${token}`));
    return { alreadyVerified: false };
  }

  /**
   * Confirms the email behind a link. Opening a real link again after the email is confirmed
   * (a second click, a mail scanner that opened it first, an older link) reports success
   * instead of an error, since the email is confirmed. It grants nothing else: no session.
   */
  async verifyEmail(token: string): Promise<{ alreadyVerified: boolean }> {
    try {
      const userId = await this.useToken(token, 'verify');
      await this.db.query('update users set email_verified_at = coalesce(email_verified_at, now()) where id = $1', [userId]);
      return { alreadyVerified: false };
    } catch (e) {
      const [row] = await this.db.query<{ verified: boolean }>(
        `select u.email_verified_at is not null as verified
           from email_tokens t join users u on u.id = t.user_id
          where t.token_hash = $1 and t.purpose = 'verify'`,
        [sha256(token)],
      );
      if (row?.verified) return { alreadyVerified: true };
      throw e;
    }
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
    const [row] = await this.db.query<UserRow>(`select ${USER_COLUMNS} from users where id = $1`, [userId]);
    // An email link alone must not get past two-step sign-in: those people sign in again with their code.
    if (row.totp_enabled_at) return { user: null, token: null };
    return { user: toSessionUser(row), token: await this.sessions.create(userId, meta) };
  }

  /** Keeps the current session and signs out the others. */
  async changePassword(user: SessionUser, currentTokenHash: string, current: string, next: string) {
    const [row] = await this.db.query<{ password_hash: string }>('select password_hash from users where id = $1', [user.id]);
    if (!(await verifyPassword(current, row.password_hash))) throw new BadRequestException('Your current password is incorrect');
    await this.db.query('update users set password_hash = $2 where id = $1', [user.id, await hashPassword(next)]);
    await this.sessions.revokeAll(user.id, currentTokenHash);
  }

  /** `avatarUrl`: a small picture as a data URL (the browser shrinks it first), or null to remove it. */
  async updateProfile(user: SessionUser, changes: { name?: string; avatarUrl?: string | null }) {
    const name = changes.name ?? user.name;
    const avatarUrl = changes.avatarUrl === undefined ? user.avatarUrl : changes.avatarUrl;
    await this.db.query('update users set name = $2, avatar_url = $3 where id = $1', [user.id, name, avatarUrl]);
    return { user: { ...user, name, avatarUrl } };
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
    twoFactorEnabled: row.totp_enabled_at !== null,
    avatarUrl: row.avatar_url,
  };
}

function firstName(name: string) {
  return name.trim().split(/\s+/)[0] || 'My';
}
