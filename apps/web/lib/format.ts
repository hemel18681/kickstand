import type { AuditEntry, Role } from './types.ts';

const ROLE_LABEL: Record<Role, string> = { owner: 'Owner', admin: 'Admin', member: 'Member' };
export const roleLabel = (r: Role) => ROLE_LABEL[r] ?? r;

/** "2 days ago", "just now", or a date once it's more than a month old. */
export function timeAgo(iso: string, now: Date = new Date()): string {
  const s = Math.round((now.getTime() - new Date(iso).getTime()) / 1000);
  if (s < 45) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} minute${m === 1 ? '' : 's'} ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hour${h === 1 ? '' : 's'} ago`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d} day${d === 1 ? '' : 's'} ago`;
  return formatDate(iso);
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

export function money(dollars: number): string {
  return `$${dollars.toLocaleString('en-US')}`;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  const first = parts[0][0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1][0] ?? '') : '';
  return (first + last).toUpperCase();
}

const article = (word: string) => (/^[aeiou]/i.test(word) ? 'an' : 'a');

function planName(id: string | null): string {
  if (!id) return 'a plan';
  return id.charAt(0).toUpperCase() + id.slice(1);
}

/** One readable line for an audit log entry. */
export function describeActivity(e: AuditEntry): string {
  const who = e.actor?.name ?? 'Kickstand';
  const meta = e.metadata ?? {};
  const role = typeof meta.role === 'string' ? roleLabel(meta.role as Role).toLowerCase() : undefined;
  switch (e.action) {
    case 'org.created':
      return `${who} created the workspace`;
    case 'org.renamed':
      return `${who} renamed the workspace to ${e.target}`;
    case 'member.invited':
      return `${who} invited ${e.target}${role ? ` as ${role}` : ''}`;
    case 'member.joined':
      return `${who} joined the workspace${role ? ` as ${role}` : ''}`;
    case 'member.role_changed': {
      const to = typeof meta.to === 'string' ? roleLabel(meta.to as Role).toLowerCase() : 'member';
      return `${who} made ${e.target} ${article(to)} ${to}`;
    }
    case 'member.removed':
      return `${who} removed ${e.target}`;
    case 'member.left':
      return `${who} left the workspace`;
    case 'invitation.revoked':
      return `${who} cancelled the invitation for ${e.target}`;
    case 'billing.checkout_started':
      return `${who} started checkout for ${planName(e.target)}`;
    case 'billing.plan_changed':
      return `Plan changed to ${planName(e.target)}`;
    case 'admin.org_suspended':
      return 'A platform admin suspended the workspace';
    case 'admin.org_unsuspended':
      return 'A platform admin lifted the suspension';
    default:
      return `${who}: ${e.action}${e.target ? ` (${e.target})` : ''}`;
  }
}

/** What the signed-in person may do to a member. Mirrors the API's rules; the API still decides. */
export function memberActions(me: Role, target: Role, isSelf: boolean, owners: number) {
  const lastOwner = target === 'owner' && owners <= 1;
  return {
    changeRole: me === 'owner' && !lastOwner,
    remove: !lastOwner && (isSelf || me === 'owner' || (me === 'admin' && target === 'member')),
    lastOwner,
  };
}

/** Roles a person may hand out in an invitation. */
export function invitableRoles(me: Role): Role[] {
  return me === 'owner' ? ['member', 'admin', 'owner'] : me === 'admin' ? ['member', 'admin'] : [];
}

export function seatPercent(used: number, limit: number): number {
  if (limit <= 0) return 100;
  return Math.min(100, Math.round((used / limit) * 100));
}

/** Pulls the first link to this app's `path` out of an email's text, for the demo inbox. */
export function linkIn(text: string, path: string): string | undefined {
  const m = text.match(new RegExp(`https?://[^\\s]+${path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[^\\s]*`));
  return m?.[0];
}
