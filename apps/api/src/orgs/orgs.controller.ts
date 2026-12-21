import { BadRequestException, Body, Controller, Delete, Get, Header, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { z } from 'zod';
import { AUDIT_GROUPS, AuditGroup, AuditService, auditWindowStart, toCsv } from '../audit/audit.service';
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
  overview(@CurrentOrg() org: OrgContext, @CurrentUser() user: SessionUser) {
    return this.orgs.overview(org, user);
  }

  /** Ticks a step of the getting-started checklist, or hides or shows the list. */
  @OrgRoles('owner', 'admin')
  @HttpCode(204)
  @Post('orgs/:orgId/setup')
  async setup(@CurrentOrg() org: OrgContext, @Body() body: unknown) {
    const { step } = parseBody(z.object({ step: z.enum(['planReviewed', 'activityViewed', 'hidden', 'shown']) }), body);
    await this.orgs.markSetup(org, step);
  }

  @OrgRoles('owner')
  @HttpCode(204)
  @Post('orgs/:orgId/transfer')
  async transfer(@CurrentOrg() org: OrgContext, @CurrentUser() user: SessionUser, @Body() body: unknown, @Req() req: AppRequest) {
    const { userId } = parseBody(z.object({ userId: z.string().uuid('Choose a member') }), body);
    await this.orgs.transferOwnership(org, user, userId, clientIp(req));
  }

  /** POST with the typed name, rather than DELETE, so the confirmation travels in a JSON body. */
  @OrgRoles('owner')
  @HttpCode(204)
  @Post('orgs/:orgId/delete')
  async deleteWorkspace(@CurrentOrg() org: OrgContext, @Body() body: unknown) {
    const { confirmName } = parseBody(z.object({ confirmName: z.string().max(200) }), body);
    await this.orgs.deleteWorkspace(org, confirmName);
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
  @HttpCode(200)
  @Post('orgs/:orgId/invitations/:invitationId/resend')
  resend(
    @CurrentOrg() org: OrgContext,
    @CurrentUser() user: SessionUser,
    @Param('invitationId', ParseUUIDPipe) id: string,
    @Body() body: unknown,
    @Req() req: AppRequest,
  ) {
    const { sendEmail } = parseBody(z.object({ sendEmail: z.boolean().default(true) }), body);
    return this.invitations.resend(org, user, id, sendEmail, clientIp(req));
  }

  /** Newest first. Filters: group (people, billing, workspace, developers), actor (a user id), q (text). */
  @OrgRoles('owner', 'admin')
  @Get('orgs/:orgId/audit-logs')
  auditLogs(@CurrentOrg() org: OrgContext, @Query() query: Record<string, string | undefined>) {
    return this.audit.search(org.id, auditQuery(org, query, 50, 200));
  }

  @OrgRoles('owner', 'admin')
  @Get('orgs/:orgId/audit-logs/export')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="activity.csv"')
  async auditCsv(@CurrentOrg() org: OrgContext, @Query() query: Record<string, string | undefined>) {
    const rows = await this.audit.search(org.id, { ...auditQuery(org, query, 5000, 5000), before: undefined });
    return toCsv([
      ['time', 'action', 'actor_name', 'actor_email', 'target', 'target_name', 'details'],
      ...rows.map((r) => [r.createdAt, r.action, r.actor?.name ?? 'System', r.actor?.email ?? '', r.target, r.targetName, JSON.stringify(r.metadata)]),
    ]);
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

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Reads the activity filters from the query string, ignoring anything malformed. */
function auditQuery(org: OrgContext, query: Record<string, string | undefined>, defaultLimit: number, maxLimit: number) {
  const limit = Math.min(Math.max(Number(query.limit) || defaultLimit, 1), maxLimit);
  const before = query.before ? new Date(query.before) : undefined;
  if (query.group && !(query.group in AUDIT_GROUPS)) {
    throw new BadRequestException(`Unknown kind of change. Use one of: ${Object.keys(AUDIT_GROUPS).join(', ')}`);
  }
  const group = query.group ? (query.group as AuditGroup) : undefined;
  return {
    limit,
    before: before && !Number.isNaN(before.getTime()) ? before : undefined,
    since: auditWindowStart(org.plan),
    group,
    actorId: query.actor && UUID.test(query.actor) ? query.actor : undefined,
    q: query.q?.slice(0, 100) || undefined,
  };
}
