import { Module } from '@nestjs/common';
import { InvitationsService } from './invitations.service';
import { OrgsController } from './orgs.controller';
import { OrgsService } from './orgs.service';

@Module({
  controllers: [OrgsController],
  providers: [OrgsService, InvitationsService],
  exports: [OrgsService, InvitationsService],
})
export class OrgsModule {}
