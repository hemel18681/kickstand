import { Controller, Get, Inject } from '@nestjs/common';
import { AppConfig, CONFIG } from './config';
import { Public } from './common/decorators';

/** What the console needs to know about how the server runs, so it never shows a link that leads nowhere. */
@Controller('config')
export class ConfigController {
  constructor(@Inject(CONFIG) private readonly config: AppConfig) {}

  @Public()
  @Get()
  get() {
    return {
      inbox: this.config.inbox,
      billingProvider: this.config.billing.provider,
      publicDemo: this.config.publicDemo,
      mailTransport: this.config.mail.transport,
    };
  }
}
