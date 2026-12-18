import { Inject, Injectable, Logger } from '@nestjs/common';
import nodemailer, { Transporter } from 'nodemailer';
import { AppConfig, CONFIG } from '../config';
import { DB, Db } from '../db/db';
import type { MailContent } from './templates';

/**
 * Every email is first written to `outbox_emails`, then sent. In the AWS path the
 * send step moves to an SQS worker (milestone M6); callers don't change.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger('Mail');
  private readonly transporter?: Transporter;

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {
    if (config.mail.transport === 'smtp') this.transporter = nodemailer.createTransport(config.mail.smtpUrl);
  }

  /** `sentBy` is the user who caused the email, when it isn't the recipient (an inviter). */
  async send(to: string, mail: MailContent, opts: { sentBy?: string } = {}): Promise<void> {
    const [row] = await this.db.query<{ id: string }>(
      `insert into outbox_emails (to_email, subject, text_body, html_body, sent_by) values ($1, $2, $3, $4, $5) returning id`,
      [to, mail.subject, mail.text, mail.html, opts.sentBy ?? null],
    );
    try {
      if (this.transporter) {
        await this.transporter.sendMail({ from: this.config.mail.from, to, subject: mail.subject, text: mail.text, html: mail.html });
      } else if (this.config.mail.transport === 'log') {
        this.logger.log(`To ${to}: ${mail.subject}\n${mail.text}`);
      }
      await this.db.query('update outbox_emails set sent_at = now() where id = $1', [row.id]);
    } catch (err) {
      // A failed email must not fail sign-up; it stays in the outbox with the error.
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(`Could not send "${mail.subject}" to ${to}: ${message}`);
      await this.db.query('update outbox_emails set error = $2 where id = $1', [row.id, message.slice(0, 500)]);
    }
  }
}
