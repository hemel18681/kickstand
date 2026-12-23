import type { InboxMode, Role } from './types.ts';

export type NavIcon = 'home' | 'team' | 'card' | 'list' | 'gear' | 'mail' | 'shield' | 'code';

export interface NavItem {
  href: string;
  label: string;
  icon: NavIcon;
  /** Group shown under its own small heading in the menu. */
  group: 'workspace' | 'platform';
}

const OVERVIEW: NavItem = { href: '/app', label: 'Overview', icon: 'home', group: 'workspace' };
const TEAM: NavItem = { href: '/app/team', label: 'Team', icon: 'team', group: 'workspace' };
const BILLING: NavItem = { href: '/app/billing', label: 'Billing', icon: 'card', group: 'workspace' };
const ACTIVITY: NavItem = { href: '/app/activity', label: 'Activity', icon: 'list', group: 'workspace' };
const DEVELOPERS: NavItem = { href: '/app/developers', label: 'Developers', icon: 'code', group: 'workspace' };
const SETTINGS: NavItem = { href: '/app/settings', label: 'Settings', icon: 'gear', group: 'workspace' };

/** The inbox link's name: the hosted demo's inbox, or a developer's local one. */
export function inboxLabel(mode: InboxMode): string {
  return mode === 'demo' ? 'Demo inbox' : 'Dev inbox';
}

/**
 * The links one person sees in the menu. The same list drives the desktop side menu
 * and the phone menu, so the two can never drift apart.
 * - No workspace: no workspace pages (they'd only say "not in a workspace"), and a
 *   platform admin with no workspace doesn't see Overview at all, since /app sends them to /admin.
 * - The inbox link only shows when this server keeps an inbox (DEMO_INBOX or local mail).
 */
export function navItems(opts: { role?: Role; inbox: InboxMode; platformAdmin: boolean }): NavItem[] {
  const manager = opts.role === 'owner' || opts.role === 'admin';
  const items: NavItem[] = opts.role
    ? [OVERVIEW, TEAM, BILLING, ...(manager ? [ACTIVITY, DEVELOPERS] : []), SETTINGS]
    : [...(opts.platformAdmin ? [] : [OVERVIEW]), SETTINGS];
  if (opts.inbox !== 'off') items.push({ href: '/app/inbox', label: inboxLabel(opts.inbox), icon: 'mail', group: 'workspace' });
  if (opts.platformAdmin) items.push({ href: '/admin', label: 'Admin panel', icon: 'shield', group: 'platform' });
  return items;
}

/** The menu item a page belongs to: its own link, or the closest parent (an admin detail page belongs to Admin panel). */
export function activeItem(pathname: string, items: NavItem[]): NavItem | undefined {
  const exact = items.find((item) => item.href === pathname);
  if (exact) return exact;
  return items.filter((item) => item.href !== '/app' && pathname.startsWith(`${item.href}/`)).sort((a, b) => b.href.length - a.href.length)[0];
}

/** The current page's name for the phone top bar, from the same list the menu uses. */
export function pageTitle(pathname: string, items: NavItem[]): string {
  return activeItem(pathname, items)?.label ?? 'Kickstand';
}
