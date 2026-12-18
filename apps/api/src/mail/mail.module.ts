import { Global, Module } from '@nestjs/common';
import { DevInboxController } from './dev-inbox.controller';
import { MailService } from './mail.service';

@Global()
@Module({ providers: [MailService], controllers: [DevInboxController], exports: [MailService] })
export class MailModule {}
