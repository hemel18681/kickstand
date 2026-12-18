import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AppConfig, CONFIG } from '../config';
import { SessionsService } from '../auth/sessions.service';
import { DB, Db } from '../db/db';
import { IS_PUBLIC, ORG_ROLES, PLATFORM_ADMIN, REQUIRE_VERIFIED } from './decorators';
import type { AppRequest, OrgContext } from './request';
import type { Role } from './validation';

/** Global guard: attaches the signed-in user, and refuses protected routes without one. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionsService,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<AppRequest>();
    const token: string | undefined = req.cookies?.[this.config.session.cookieName];
    if (token) {
      const found = await this.sessions.resolve(token);
      if (found) {
        req.user = found.user;
        req.sessionTokenHash = found.tokenHash;
      }
    }
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;
    if (!req.user) throw new UnauthorizedException('Please sign in');
    if (this.reflector.getAllAndOverride<boolean>(REQUIRE_VERIFIED, targets) && !req.user.emailVerified) {
      throw new ForbiddenException('Verify your email address first');
    }
    if (this.reflector.getAllAndOverride<boolean>(PLATFORM_ADMIN, targets) && !req.user.isPlatformAdmin) {
      throw new ForbiddenException('Platform admins only');
    }
    return true;
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Global guard for every route with an `:orgId` parameter. It is the one place that
 * decides tenant access: non-members get 404 (so workspace ids can't be probed),
 * members without the right role get 403. Handlers then read the workspace from
 * `@CurrentOrg()`, never from the request body.
 */
@Injectable()
export class OrgGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(DB) private readonly db: Db,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<AppRequest>();
    const param = req.params?.orgId;
    const orgId = Array.isArray(param) ? param[0] : param;
    if (!orgId) return true;
    if (!req.user || !UUID.test(orgId)) throw new NotFoundException('Workspace not found');

    const [row] = await this.db.query<{
      id: string;
      name: string;
      slug: string;
      plan: OrgContext['plan'];
      suspended_at: Date | null;
      role: Role;
    }>(
      `select o.id, o.name, o.slug, o.plan, o.suspended_at, m.role
         from memberships m join organizations o on o.id = m.org_id
        where m.org_id = $1 and m.user_id = $2`,
      [orgId, req.user.id],
    );
    if (!row) throw new NotFoundException('Workspace not found');

    const allowed = this.reflector.getAllAndOverride<Role[] | undefined>(ORG_ROLES, [ctx.getHandler(), ctx.getClass()]);
    if (allowed?.length && !allowed.includes(row.role)) {
      throw new ForbiddenException(`Only ${allowed.join(' or ')} roles can do this`);
    }
    if (row.suspended_at && req.method !== 'GET') {
      throw new ForbiddenException('This workspace is suspended. Contact support.');
    }
    req.org = {
      id: row.id,
      name: row.name,
      slug: row.slug,
      plan: row.plan,
      suspended: row.suspended_at !== null,
      role: row.role,
    };
    return true;
  }
}
