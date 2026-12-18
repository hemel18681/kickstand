export type Role = 'owner' | 'admin' | 'member';
export type PlanId = 'free' | 'pro' | 'business';

export interface User {
  id: string;
  email: string;
  name: string;
  emailVerified: boolean;
  isPlatformAdmin: boolean;
}

export interface Workspace {
  id: string;
  name: string;
  slug: string;
  plan: PlanId;
  role: Role;
  suspended: boolean;
}

export interface Me {
  user: User;
  workspaces: Workspace[];
}

export interface Plan {
  id: PlanId;
  name: string;
  priceMonthly: number;
  seats: number;
  features: string[];
}

export interface BillingSummary {
  plan: Plan;
  status: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  hasBillingAccount: boolean;
  seats: { used: number; limit: number };
  provider: 'stripe' | 'fake';
}

export interface AuditEntry {
  id: string;
  action: string;
  target: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
  actor: { name: string; email: string } | null;
}

export interface Overview extends Workspace {
  members: number;
  pendingInvitations: number;
  billing: BillingSummary;
  recentActivity: AuditEntry[];
}

export interface Member {
  userId: string;
  name: string;
  email: string;
  role: Role;
  joinedAt: string;
}

export interface Invitation {
  id: string;
  email: string;
  role: Role;
  invitedBy: string | null;
  createdAt: string;
  expiresAt: string;
  expired: boolean;
}

export interface InvitationPreview {
  orgName: string;
  email: string;
  role: Role;
  invitedBy: string | null;
  status: 'pending' | 'accepted' | 'revoked' | 'expired';
}

export interface AdminStats {
  users: number;
  workspaces: number;
  newUsers7d: number;
  suspended: number;
  plans: Record<PlanId, number>;
  estimatedMrr: number;
}

export interface AdminOrg {
  id: string;
  name: string;
  plan: PlanId;
  status: string | null;
  suspended: boolean;
  createdAt: string;
  members: number;
  ownerEmail: string | null;
}

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  verified: boolean;
  platformAdmin: boolean;
  createdAt: string;
  workspaces: number;
}

export interface InboxEmail {
  id: string;
  to: string;
  subject: string;
  text: string;
  createdAt: string;
}
