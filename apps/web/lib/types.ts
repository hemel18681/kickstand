export type Role = 'owner' | 'admin' | 'member';
export type PlanId = 'free' | 'pro' | 'business';

export interface User {
  id: string;
  email: string;
  name: string;
  emailVerified: boolean;
  isPlatformAdmin: boolean;
  twoFactorEnabled: boolean;
  /** A small data: URL (png, jpeg or webp) or null for initials. */
  avatarUrl: string | null;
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
  /** Unused two-step recovery codes; 0 when two-step sign-in is off. */
  recoveryCodesLeft: number;
}

/** What sign-in answers when the account has two-step sign-in on. */
export interface TwoFactorChallenge {
  twoFactorRequired: true;
  ticket: string;
}

export type InboxMode = 'local' | 'demo' | 'off';

/** GET /api/config: what this server is set up to do, so screens only offer what works. */
export interface AppConfig {
  inbox: InboxMode;
  billingProvider: 'stripe' | 'fake';
  publicDemo: boolean;
  mailTransport: string;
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
  /** A paid plan that is running (it may be set to end). */
  hasSubscription: boolean;
  paymentMethod: PaymentMethod | null;
  seats: { used: number; limit: number };
  provider: 'stripe' | 'fake';
}

export interface PaymentMethod {
  brand: string;
  last4: string;
  expMonth: number;
  expYear: number;
}

export interface Invoice {
  id: string;
  number: string | null;
  description: string;
  /** In cents. */
  amount: number;
  currency: string;
  status: string;
  createdAt: string;
  url: string | null;
}

export interface PlanPreview {
  from: PlanId;
  to: PlanId;
  /** Positive: charged today. Negative: credited on the next invoice. */
  dueNowCents: number;
  nextAmountCents: number;
  nextDate: string | null;
  /** Moving to Free: the date the paid plan ends. */
  endsAt: string | null;
  seats: { used: number; limit: number };
  fits: boolean;
  needsCheckout: boolean;
}

export interface AuditEntry {
  id: string;
  action: string;
  target: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
  /** The person's current name when the target is someone's email. */
  targetName?: string | null;
  actor: { id?: string; name: string; email: string } | null;
}

export type AuditGroup = 'people' | 'billing' | 'workspace' | 'developers';

export interface SetupSteps {
  emailConfirmed: boolean;
  named: boolean;
  invited: boolean;
  planPicked: boolean;
  activityViewed: boolean;
}

export interface SetupStatus {
  steps: SetupSteps;
  done: number;
  total: number;
  hidden: boolean;
}

export interface Overview extends Workspace {
  suspensionReason: string | null;
  /** The getting-started checklist; null for members. */
  setup: SetupStatus | null;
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

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface AdminOrgDetail {
  id: string;
  name: string;
  slug: string;
  plan: PlanId;
  status: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  billingCustomer: string | null;
  suspended: boolean;
  suspendedAt: string | null;
  suspensionReason: string | null;
  createdAt: string;
  members: Member[];
  activity: AuditEntry[];
}

export interface AdminUserDetail {
  id: string;
  name: string;
  email: string;
  verified: boolean;
  platformAdmin: boolean;
  twoFactor: boolean;
  createdAt: string;
  lastSeenAt: string | null;
  activeSessions: number;
  workspaces: { id: string; name: string; plan: PlanId; role: Role; suspended: boolean }[];
}

export interface SignInSession {
  id: string;
  userAgent: string | null;
  ip: string | null;
  lastSeenAt: string;
  createdAt: string;
  current: boolean;
}

export interface ApiKey {
  id: string;
  name: string;
  /** e.g. ks_test_••••a1B2; the full key is only shown once, when it's made. */
  hint: string;
  lastUsedAt: string | null;
  createdAt: string;
  createdBy: string | null;
}

export interface NewApiKey {
  id: string;
  name: string;
  key: string;
  hint: string;
  createdAt: string;
}

export interface WebhookDelivery {
  id: string;
  event: string;
  statusCode: number | null;
  ok: boolean;
  error: string | null;
  durationMs: number | null;
  createdAt: string;
}

export interface Webhook {
  id: string;
  url: string;
  events: string[];
  secret: string;
  createdAt: string;
  deliveries: WebhookDelivery[];
}
