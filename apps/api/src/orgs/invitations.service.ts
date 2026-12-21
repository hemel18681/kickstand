import { BadRequestException, ConflictException, ForbiddenException, GoneException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { SeatLimitException } from '../common/errors';
import { AuditService } from '../audit/audit.service';
import { PLANS } from '../billing/plans';
import { AppConfig, CONFIG } from '../config';
import { randomToken, sha256 } from '../common/crypto';
import type { OrgContext, SessionUser } from '../common/request';
import type { Role } from '../common/validation';
import { DB, Db, Queryable } from '../db/db';
import { MailService } from '../mail/mail.service';
import { invitation } from '../mail/templates';

const INVITE_DAYS = 7;

interface InviteRow {
  id: string;
  org_id: string;
  org_name: string;
  email: string;
  role: Role;
  expires_at: Date;
  accepted_at: Date | null;
  revoked_at: Date | null;
  inviter_name: string | null;
}

@Injectable()
export class InvitationsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CONFIG) private readonly config: AppConfig,
    private readonly audit: AuditService,
    private readonly mail: MailService,
  ) {}

  async list(orgId: string) {
    const rows = await this.db.query<{ id: string; email: string; role: Role; expires_at: Date; created_at: Date; inviter: string | null }>(
      `select i.id, i.email, i.role, i.expires_at, i.created_at, u.name as inviter
         from invitations i left join users u on u.id = i.invited_by
        where i.org_id = $1 and i.accepted_at is null and i.revoked_at is null
        order by i.created_at desc`,
      [orgId],
    );
    return rows.map((r) => ({
      id: r.id,
      email: r.email,
      role: r.role,
      invitedBy: r.inviter,
      createdAt: r.created_at,
      expiresAt: r.expires_at,
      expired: new Date(r.expires_at).getTime() < Date.now(),
    }));
  }

  async create(org: OrgContext, actor: SessionUser, email: string, role: Role, ip?: string) {
    if (role === 'owner' && org.role !== 'owner') throw new ForbiddenException('Only owners can invite owners');

    const token = randomToken();
    const invite = await this.db.transaction(async (tx) => {
      // Lock the workspace row so two invites can't both take the last seat.
      await tx.query('select id from organizations where id = $1 for update', [org.id]);
      const [member] = await tx.query(
        'select 1 from memberships m join users u on u.id = m.user_id where m.org_id = $1 and lower(u.email) = $2',
        [org.id, email],
      );
      if (member) throw new ConflictException('That person is already in this workspace');

      // A new invite to the same address replaces the old one (and frees its seat).
      await tx.query(
        `update invitations set revoked_at = now()
          where org_id = $1 and lower(email) = $2 and accepted_at is null and revoked_at is null`,
        [org.id, email],
      );
      const used = await this.seatsUsed(tx, org.id);
      const limit = PLANS[org.plan].seats;
      if (used >= limit) {
        throw new SeatLimitException(`Your ${PLANS[org.plan].name} plan includes ${limit} seats, and all are taken. Upgrade to invite more people.`);
      }
      const [row] = await tx.query<{ id: string; expires_at: Date }>(
        `insert into invitations (org_id, email, role, token_hash, invited_by, expires_at)
         values ($1, $2, $3, $4, $5, now() + interval '${INVITE_DAYS} days') returning id, expires_at`,
        [org.id, email, role, sha256(token), actor.id],
      );
      await this.audit.record({ orgId: org.id, actorUserId: actor.id, action: 'member.invited', target: email, metadata: { role }, ip }, tx);
      return row;
    });

    await this.mail.send(email, invitation(org.name, actor.name, role, `${this.config.appUrl}/invite/${token}`), { sentBy: actor.id });
    return { id: invite.id, email, role, expiresAt: invite.expires_at };
  }

  async revoke(org: OrgContext, actor: SessionUser, invitationId: string, ip?: string) {
    const [row] = await this.db.query<{ email: string }>(
      `update invitations set revoked_at = now()
        where id = $1 and org_id = $2 and accepted_at is null and revoked_at is null returning email`,
      [invitationId, org.id],
    );
    if (!row) throw new NotFoundException('Invitation not found');
    await this.audit.record({ orgId: org.id, actorUserId: actor.id, action: 'invitation.revoked', target: row.email, ip });
  }

  /**
   * Gives a pending invitation a fresh link that works for another 7 days, and emails it
   * when asked. The old link stops working. Used by "Resend" and "Copy link".
   */
  async resend(org: OrgContext, actor: SessionUser, invitationId: string, sendEmail: boolean, ip?: string) {
    const token = randomToken();
    const [row] = await this.db.query<{ email: string; role: Role; expires_at: Date }>(
      `update invitations set token_hash = $3, expires_at = now() + interval '${INVITE_DAYS} days'
        where id = $1 and org_id = $2 and accepted_at is null and revoked_at is null
        returning email, role, expires_at`,
      [invitationId, org.id, sha256(token)],
    );
    if (!row) throw new NotFoundException('Invitation not found');
    const url = `${this.config.appUrl}/invite/${token}`;
    if (sendEmail) await this.mail.send(row.email, invitation(org.name, actor.name, row.role, url), { sentBy: actor.id });
    await this.audit.record({ orgId: org.id, actorUserId: actor.id, action: 'invitation.resent', target: row.email, metadata: { emailed: sendEmail }, ip });
    return { id: invitationId, email: row.email, expiresAt: row.expires_at, url };
  }

  /** What the invite page shows before the person signs in. */
  async preview(token: string) {
    const row = await this.find(this.db, token);
    return {
      orgName: row.org_name,
      email: row.email,
      role: row.role,
      invitedBy: row.inviter_name,
      status: this.status(row),
    };
  }

  /**
   * Joins the workspace. The signed-in email must match the invited one, which
   * also proves the person owns that address, so it marks the email verified.
   */
  async accept(token: string, user: SessionUser, ip?: string, tx?: Queryable) {
    const run = async (q: Queryable) => {
      const row = await this.find(q, token, true);
      const status = this.status(row);
      if (status !== 'pending') throw new GoneException(`This invitation is ${status}`);
      if (row.email.toLowerCase() !== user.email.toLowerCase()) {
        throw new ForbiddenException(`This invitation is for ${row.email}. Sign in with that address to accept it.`);
      }
      await q.query(
        `insert into memberships (org_id, user_id, role) values ($1, $2, $3)
         on conflict (org_id, user_id) do nothing`,
        [row.org_id, user.id, row.role],
      );
      await q.query('update invitations set accepted_at = now() where id = $1', [row.id]);
      await q.query('update users set email_verified_at = coalesce(email_verified_at, now()) where id = $1', [user.id]);
      await this.audit.record({ orgId: row.org_id, actorUserId: user.id, action: 'member.joined', target: user.email, metadata: { role: row.role }, ip }, q);
      return { orgId: row.org_id, orgName: row.org_name, role: row.role };
    };
    return tx ? run(tx) : this.db.transaction(run);
  }

  private async find(q: Queryable, token: string, lock = false): Promise<InviteRow> {
    if (!token || token.length > 100) throw new BadRequestException('Invalid invitation link');
    const [row] = await q.query<InviteRow>(
      `select i.id, i.org_id, o.name as org_name, i.email, i.role, i.expires_at, i.accepted_at, i.revoked_at, u.name as inviter_name
         from invitations i
         join organizations o on o.id = i.org_id
         left join users u on u.id = i.invited_by
        where i.token_hash = $1 ${lock ? 'for update of i' : ''}`,
      [sha256(token)],
    );
    if (!row) throw new NotFoundException('This invitation link is not valid');
    return row;
  }

  private status(row: InviteRow): 'pending' | 'accepted' | 'revoked' | 'expired' {
    if (row.accepted_at) return 'accepted';
    if (row.revoked_at) return 'revoked';
    if (new Date(row.expires_at).getTime() < Date.now()) return 'expired';
    return 'pending';
  }

  private async seatsUsed(q: Queryable, orgId: string) {
    const [row] = await q.query<{ n: number }>(
      `select (select count(*) from memberships where org_id = $1)
            + (select count(*) from invitations where org_id = $1 and accepted_at is null
                 and revoked_at is null and expires_at > now()) as n`,
      [orgId],
    );
    return Number(row.n);
  }
}
