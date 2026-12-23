import type { AuditEntry, Member, Role } from './types.ts';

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

/** "1 person", "3 people", "1 member", "2 members". Irregular plurals are passed in. */
export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** Who did it, for an audit line. Entries with no person behind them come from Kickstand itself (billing, renewals). */
export const actorName = (e: AuditEntry) => e.actor?.name ?? 'Kickstand';

/** One readable line for an audit log entry. People are named by their current name when the API knows it. */
export function describeActivity(e: AuditEntry): string {
  const who = actorName(e);
  const meta = e.metadata ?? {};
  const target = e.targetName || e.target;
  const role = typeof meta.role === 'string' ? roleLabel(meta.role as Role).toLowerCase() : undefined;
  switch (e.action) {
    case 'org.created':
      return `${who} created the workspace`;
    case 'org.renamed':
      return typeof meta.from === 'string' ? `${who} renamed the workspace from ${meta.from} to ${e.target}` : `${who} renamed the workspace to ${e.target}`;
    case 'org.ownership_transferred':
      return `${who} handed ownership to ${target}`;
    case 'member.invited':
      return `${who} invited ${e.target}${role ? ` as ${role}` : ''}`;
    case 'invitation.resent':
      return `${who} sent a new invitation link to ${e.target}`;
    case 'member.joined':
      return `${who} joined the workspace${role ? ` as ${role}` : ''}`;
    case 'member.role_changed': {
      const to = typeof meta.to === 'string' ? roleLabel(meta.to as Role).toLowerCase() : 'member';
      return `${who} made ${target} ${article(to)} ${to}`;
    }
    case 'member.removed':
      return `${who} removed ${target}`;
    case 'member.left':
      return `${who} left the workspace`;
    case 'invitation.revoked':
      return `${who} cancelled the invitation for ${e.target}`;
    case 'billing.checkout_started':
      return `${who} started checkout for ${planName(e.target)}`;
    case 'billing.plan_changed': {
      const from = typeof meta.from === 'string' && meta.from !== e.target ? ` from ${planName(meta.from)}` : '';
      return e.actor ? `${who} changed the plan${from} to ${planName(e.target)}` : `Plan changed${from} to ${planName(e.target)}`;
    }
    case 'billing.cancel_scheduled':
      return typeof meta.endsAt === 'string'
        ? `${who} cancelled ${planName(e.target)}. It ends ${formatDate(meta.endsAt)}`
        : `${who} cancelled ${planName(e.target)}`;
    case 'billing.resumed':
      return `${who} resumed ${planName(e.target)}`;
    case 'apikey.created':
      return `${who} created the API key "${e.target}"`;
    case 'apikey.revoked':
      return `${who} revoked the API key "${e.target}"`;
    case 'webhook.created':
      return `${who} added a webhook for ${e.target}`;
    case 'webhook.updated':
      return `${who} changed the webhook for ${e.target}`;
    case 'webhook.deleted':
      return `${who} deleted the webhook for ${e.target}`;
    case 'admin.org_suspended':
      return 'A platform admin suspended the workspace';
    case 'admin.org_unsuspended':
      return 'A platform admin restored the workspace';
    default:
      return `${who}: ${e.action}${e.target ? ` (${e.target})` : ''}`;
  }
}

/** Cents to a price: 1900 -> "$19.00", -650 -> "-$6.50". */
export function cents(amount: number): string {
  const abs = Math.abs(amount) / 100;
  return `${amount < 0 ? '-' : ''}$${abs.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** A short name for the browser and system behind a session: "Chrome on Windows". */
export function deviceLabel(userAgent: string | null): string {
  if (!userAgent) return 'Unknown device';
  const browser = /Edg\//.test(userAgent)
    ? 'Edge'
    : /OPR\//.test(userAgent)
      ? 'Opera'
      : /Firefox\//.test(userAgent)
        ? 'Firefox'
        : /Chrome\//.test(userAgent)
          ? 'Chrome'
          : /Safari\//.test(userAgent)
            ? 'Safari'
            : /curl|node|undici/i.test(userAgent)
              ? 'A script'
              : 'A browser';
  const os = /Windows/.test(userAgent)
    ? 'Windows'
    : /iPhone|iPad/.test(userAgent)
      ? 'iOS'
      : /Android/.test(userAgent)
        ? 'Android'
        : /Mac OS X/.test(userAgent)
          ? 'macOS'
          : /Linux/.test(userAgent)
            ? 'Linux'
            : '';
  return os ? `${browser} on ${os}` : browser;
}

/** Where a session signed in from, as the start of a line: "203.0.113.7, ". Loopback reads "This computer, ". */
export function placeLabel(ip: string | null | undefined): string {
  if (!ip) return '';
  const plain = ip.replace(/^::ffff:/, '');
  if (plain === '::1' || plain === '127.0.0.1') return 'This computer, ';
  return `${plain}, `;
}

/** "Expires in 3 days", "Expires tomorrow", "Expired". */
export function expiresLabel(iso: string, now: Date = new Date()): string {
  const ms = new Date(iso).getTime() - now.getTime();
  if (ms <= 0) return 'Expired';
  // Rounded, so a 7-day invitation sent a minute ago reads "7 days", not "6 days".
  if (ms >= 86_400_000) {
    const days = Math.round(ms / 86_400_000);
    return days >= 2 ? `Expires in ${days} days` : 'Expires tomorrow';
  }
  const hours = Math.max(1, Math.floor(ms / 3_600_000));
  return `Expires in ${plural(hours, 'hour')}`;
}

export const planLabel = planName;

/** What the signed-in person may do to a member. Mirrors the API's rules; the API still decides. */
export function memberActions(me: Role, target: Role, isSelf: boolean, owners: number) {
  const lastOwner = target === 'owner' && owners <= 1;
  return {
    changeRole: me === 'owner' && !lastOwner,
    remove: !lastOwner && (isSelf || me === 'owner' || (me === 'admin' && target === 'member')),
    lastOwner,
  };
}

/**
 * Whoever joined first comes first, then by name. Role is left out on purpose: a row stays where it
 * is when its role changes, so it doesn't jump away from the pointer right after a change.
 */
export function sortMembers(list: Member[]): Member[] {
  return [...list].sort((a, b) => a.joinedAt.localeCompare(b.joinedAt) || a.name.localeCompare(b.name));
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
