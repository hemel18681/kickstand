import { SetMetadata } from '@nestjs/common';
import type { Role } from './validation';

export const IS_PUBLIC = 'ks:public';
export const REQUIRE_VERIFIED = 'ks:verified';
export const PLATFORM_ADMIN = 'ks:platform-admin';
export const ORG_ROLES = 'ks:org-roles';

/** No session needed. The user is still attached when a valid cookie is sent. */
export const Public = () => SetMetadata(IS_PUBLIC, true);
/** The signed-in user must have verified their email. */
export const RequireVerified = () => SetMetadata(REQUIRE_VERIFIED, true);
/** Only platform admins (set by ADMIN_EMAILS). */
export const PlatformAdmin = () => SetMetadata(PLATFORM_ADMIN, true);
/** On routes with an `:orgId` parameter: which workspace roles may call it. Default: any member. */
export const OrgRoles = (...roles: Role[]) => SetMetadata(ORG_ROLES, roles);
