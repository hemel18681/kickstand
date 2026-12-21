import { Controller, Get, Inject, NotFoundException } from '@nestjs/common';
import { AppConfig, CONFIG } from '../config';
import { CurrentUser, SessionUser } from '../common/request';
import { DB, Db } from '../db/db';

/**
 * The demo inbox, so confirming an email or accepting an invite works without a real mailbox.
 *
 * - 'local' (development with MAIL_TRANSPORT=log, console on localhost): every email the
 *   app sent, reset links included, because only you can reach it.
 * - 'demo' (DEMO_INBOX=true on a hosted demo): a visitor sees the emails sent to their own
 *   address and the invitations they sent, and never a password-reset link.
 */
@Controller('dev/inbox')
export class DevInboxController {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  @Get()
  async list(@CurrentUser() user: SessionUser) {
    if (this.config.inbox === 'off') throw new NotFoundException();
    const rows =
      this.config.inbox === 'local'
        ? await this.db.query<Row>(
            `select id, to_email, subject, text_body, created_at from outbox_emails order by created_at desc limit 50`,
          )
        : await this.db.query<Row>(
            `select id, to_email, subject, text_body, created_at from outbox_emails
              where (lower(to_email) = lower($1) or sent_by = $2) and subject not ilike '%reset%'
              order by created_at desc limit 20`,
            [user.email, user.id],
          );
    return rows.map((r) => ({ id: r.id, to: r.to_email, subject: r.subject, text: r.text_body, createdAt: r.created_at }));
  }
}

interface Row {
  id: string;
  to_email: string;
  subject: string;
  text_body: string;
  created_at: Date;
}
