import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { z } from 'zod';
import { AuditService, auditWindowStart } from '../audit/audit.service';
import { OrgRoles, Public, RequireVerified } from '../common/decorators';
import { clientIp, CurrentOrg, CurrentUser } from '../common/request';
import type { AppRequest, OrgContext, SessionUser } from '../common/request';
import { emailSchema, nameSchema, parseBody, roleSchema } from '../common/validation';
import { InvitationsService } from './invitations.service';
import { OrgsService } from './orgs.service';

@Controller()
export class OrgsController {
  constructor(
    private readonly orgs: OrgsService,
    private readonly invitations: InvitationsService,
    private readonly audit: AuditService,
  ) {}

  @Get('orgs')
  mine(@CurrentUser() user: SessionUser) {
    return this.orgs.listForUser(user.id);
  }

  @Post('orgs')
  async create(@CurrentUser() user: SessionUser, @Body() body: unknown, @Req() req: AppRequest) {
    const { name } = parseBody(z.object({ name: nameSchema }), body);
    const org = await this.orgs.create(user.id, name, undefined, clientIp(req));
    return { ...org, role: 'owner' as const };
  }

  @Get('orgs/:orgId')
  overview(@CurrentOrg() org: OrgContext) {
    return this.orgs.overview(org);
  }

  @OrgRoles('owner', 'admin')
  @Patch('orgs/:orgId')
  rename(@CurrentOrg() org: OrgContext, @CurrentUser() user: SessionUser, @Body() body: unknown, @Req() req: AppRequest) {
    const { name } = parseBody(z.object({ name: nameSchema }), body);
    return this.orgs.rename(org, user, name, clientIp(req));
  }

  @Get('orgs/:orgId/members')
  members(@CurrentOrg() org: OrgContext) {
    return this.orgs.members(org.id);
  }

  @OrgRoles('owner')
  @HttpCode(204)
  @Patch('orgs/:orgId/members/:userId')
  async changeRole(
    @CurrentOrg() org: OrgContext,
    @CurrentUser() user: SessionUser,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() body: unknown,
    @Req() req: AppRequest,
  ) {
    const { role } = parseBody(z.object({ role: roleSchema }), body);
    await this.orgs.changeRole(org, user, userId, role, clientIp(req));
  }

  /** Any member may call this for themselves (leave); otherwise the role rules in OrgsService apply. */
  @HttpCode(204)
  @Delete('orgs/:orgId/members/:userId')
  async remove(@CurrentOrg() org: OrgContext, @CurrentUser() user: SessionUser, @Param('userId', ParseUUIDPipe) userId: string, @Req() req: AppRequest) {
    await this.orgs.removeMember(org, user, userId, clientIp(req));
  }

  @OrgRoles('owner', 'admin')
  @Get('orgs/:orgId/invitations')
  listInvitations(@CurrentOrg() org: OrgContext) {
    return this.invitations.list(org.id);
  }

  @OrgRoles('owner', 'admin')
  @RequireVerified()
  @Post('orgs/:orgId/invitations')
  invite(@CurrentOrg() org: OrgContext, @CurrentUser() user: SessionUser, @Body() body: unknown, @Req() req: AppRequest) {
    const { email, role } = parseBody(z.object({ email: emailSchema, role: roleSchema.default('member') }), body);
    return this.invitations.create(org, user, email, role, clientIp(req));
  }

  @OrgRoles('owner', 'admin')
  @HttpCode(204)
  @Delete('orgs/:orgId/invitations/:invitationId')
  async revoke(
    @CurrentOrg() org: OrgContext,
    @CurrentUser() user: SessionUser,
    @Param('invitationId', ParseUUIDPipe) id: string,
    @Req() req: AppRequest,
  ) {
    await this.invitations.revoke(org, user, id, clientIp(req));
  }

  @OrgRoles('owner', 'admin')
  @Get('orgs/:orgId/audit-logs')
  auditLogs(@CurrentOrg() org: OrgContext, @Query('limit') limit?: string, @Query('before') before?: string) {
    const n = Math.min(Math.max(Number(limit) || 50, 1), 200);
    const date = before ? new Date(before) : undefined;
    return this.audit.list(org.id, n, date && !Number.isNaN(date.getTime()) ? date : undefined, auditWindowStart(org.plan));
  }

  @Public()
  @Get('invitations/:token')
  preview(@Param('token') token: string) {
    return this.invitations.preview(token);
  }

  @HttpCode(200)
  @Post('invitations/:token/accept')
  accept(@Param('token') token: string, @CurrentUser() user: SessionUser, @Req() req: AppRequest) {
    return this.invitations.accept(token, user, clientIp(req));
  }
}
