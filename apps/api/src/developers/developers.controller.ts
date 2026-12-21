import {
  CanActivate,
  Controller,
  Delete,
  ExecutionContext,
  ForbiddenException,
  Get,
  HttpCode,
  Injectable,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Body,
  Req,
  UnauthorizedException,
  UseGuards,
  createParamDecorator,
} from '@nestjs/common';
import { z } from 'zod';
import { OrgRoles, Public, RequireVerified } from '../common/decorators';
import { clientIp, CurrentOrg, CurrentUser } from '../common/request';
import type { AppRequest, OrgContext, SessionUser } from '../common/request';
import { parseBody } from '../common/validation';
import { OrgsService } from '../orgs/orgs.service';
import { ApiKeyOrg, ApiKeysService } from './api-keys.service';
import { WEBHOOK_EVENTS, WebhooksService } from './webhooks.service';

const keySchema = z.object({ name: z.string().trim().min(1, 'Give the key a name').max(60, 'Keep it under 60 characters') });
const hookSchema = z.object({
  url: z.string().trim().min(1, 'Enter the address to send events to').max(500, 'That address is too long'),
  events: z.array(z.enum(WEBHOOK_EVENTS)).max(WEBHOOK_EVENTS.length).default([]),
});

/** API keys and webhooks, for owners and admins. */
@OrgRoles('owner', 'admin')
@Controller()
export class DevelopersController {
  constructor(
    private readonly keys: ApiKeysService,
    private readonly hooks: WebhooksService,
  ) {}

  @Get('orgs/:orgId/api-keys')
  listKeys(@CurrentOrg() org: OrgContext) {
    return this.keys.list(org.id);
  }

  @RequireVerified()
  @Post('orgs/:orgId/api-keys')
  createKey(@CurrentOrg() org: OrgContext, @CurrentUser() user: SessionUser, @Body() body: unknown, @Req() req: AppRequest) {
    const { name } = parseBody(keySchema, body);
    return this.keys.create(org, user, name, clientIp(req));
  }

  @HttpCode(204)
  @Delete('orgs/:orgId/api-keys/:id')
  revokeKey(@CurrentOrg() org: OrgContext, @CurrentUser() user: SessionUser, @Param('id', ParseUUIDPipe) id: string, @Req() req: AppRequest) {
    return this.keys.revoke(org, user, id, clientIp(req));
  }

  @Get('orgs/:orgId/webhooks')
  async listHooks(@CurrentOrg() org: OrgContext) {
    return { events: WEBHOOK_EVENTS, items: await this.hooks.list(org.id) };
  }

  @RequireVerified()
  @Post('orgs/:orgId/webhooks')
  createHook(@CurrentOrg() org: OrgContext, @CurrentUser() user: SessionUser, @Body() body: unknown, @Req() req: AppRequest) {
    const { url, events } = parseBody(hookSchema, body);
    return this.hooks.create(org, user, url, events, clientIp(req));
  }

  @HttpCode(204)
  @Patch('orgs/:orgId/webhooks/:id')
  updateHook(
    @CurrentOrg() org: OrgContext,
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
    @Req() req: AppRequest,
  ) {
    const { url, events } = parseBody(hookSchema, body);
    return this.hooks.update(org, user, id, url, events, clientIp(req));
  }

  @HttpCode(204)
  @Delete('orgs/:orgId/webhooks/:id')
  removeHook(@CurrentOrg() org: OrgContext, @CurrentUser() user: SessionUser, @Param('id', ParseUUIDPipe) id: string, @Req() req: AppRequest) {
    return this.hooks.remove(org, user, id, clientIp(req));
  }

  @HttpCode(200)
  @Post('orgs/:orgId/webhooks/:id/test')
  testHook(@CurrentOrg() org: OrgContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.hooks.sendTest(org, id);
  }
}

type KeyRequest = AppRequest & { apiKeyOrg?: ApiKeyOrg };

/** Lets a request in with `Authorization: Bearer ks_...` instead of a session cookie. */
@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(private readonly keys: ApiKeysService) {}

  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<KeyRequest>();
    const header = String(req.headers.authorization ?? '');
    const match = /^Bearer\s+(\S+)$/i.exec(header);
    if (!match) throw new UnauthorizedException('Send your API key as "Authorization: Bearer <key>"');
    const org = await this.keys.resolve(match[1]);
    if (!org) throw new UnauthorizedException('That API key is not valid or was revoked');
    if (org.suspended) throw new ForbiddenException('This workspace is suspended');
    req.apiKeyOrg = org;
    return true;
  }
}

const KeyOrg = createParamDecorator((_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<KeyRequest>().apiKeyOrg!);

/** A small read-only API that a workspace's API keys can call. */
@Public()
@UseGuards(ApiKeyGuard)
@Controller('v1')
export class PublicApiController {
  constructor(private readonly orgs: OrgsService) {}

  @Get('workspace')
  workspace(@KeyOrg() org: ApiKeyOrg) {
    return { id: org.id, name: org.name, slug: org.slug, plan: org.plan };
  }

  @Get('members')
  async members(@KeyOrg() org: ApiKeyOrg) {
    const members = await this.orgs.members(org.id);
    return { items: members };
  }
}
