import { Controller, Get, Inject, NotFoundException } from '@nestjs/common';
import { AppConfig, CONFIG } from '../config';
import { CurrentUser, SessionUser } from '../common/request';
import { DB, Db } from '../db/db';

/**
 * Demo only (DEMO_INBOX=true): shows a signed-in visitor the emails sent to their own
 * address, and the invitations they sent, so the live demo works without a real mailbox.
 * Nobody can read anyone else's mail through it. Password-reset links are never shown:
 * a visitor who forgot a demo password just signs up again.
 */
@Controller('dev/inbox')
export class DevInboxController {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  @Get()
  async list(@CurrentUser() user: SessionUser) {
    if (!this.config.demoInbox) throw new NotFoundException();
    const rows = await this.db.query<{ id: string; to_email: string; subject: string; text_body: string; created_at: Date }>(
      `select id, to_email, subject, text_body, created_at from outbox_emails
        where (lower(to_email) = lower($1) or sent_by = $2) and subject not ilike '%reset%'
        order by created_at desc limit 20`,
      [user.email, user.id],
    );
    return rows.map((r) => ({ id: r.id, to: r.to_email, subject: r.subject, text: r.text_body, createdAt: r.created_at }));
  }
}
