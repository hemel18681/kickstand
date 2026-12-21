import { Module } from '@nestjs/common';
import { OrgsModule } from '../orgs/orgs.module';
import { ApiKeysService } from './api-keys.service';
import { ApiKeyGuard, DevelopersController, PublicApiController } from './developers.controller';
import { WebhooksService } from './webhooks.service';

@Module({
  imports: [OrgsModule],
  controllers: [DevelopersController, PublicApiController],
  providers: [ApiKeysService, WebhooksService, ApiKeyGuard],
  exports: [WebhooksService],
})
export class DevelopersModule {}
