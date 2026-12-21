import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { Role } from './validation';

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  emailVerified: boolean;
  isPlatformAdmin: boolean;
  twoFactorEnabled: boolean;
  avatarUrl: string | null;
}

export interface OrgContext {
  id: string;
  name: string;
  slug: string;
  plan: 'free' | 'pro' | 'business';
  suspended: boolean;
  role: Role;
}

export interface AppRequest extends Request {
  user?: SessionUser;
  sessionTokenHash?: string;
  org?: OrgContext;
  rawBody?: Buffer;
}

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext) => {
  return ctx.switchToHttp().getRequest<AppRequest>().user;
});

export const CurrentOrg = createParamDecorator((_: unknown, ctx: ExecutionContext) => {
  return ctx.switchToHttp().getRequest<AppRequest>().org;
});

export function clientIp(req: Request): string | undefined {
  return req.ip ?? req.socket?.remoteAddress ?? undefined;
}
