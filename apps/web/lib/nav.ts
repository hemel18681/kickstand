import type { Role } from './types.ts';

export type NavIcon = 'home' | 'team' | 'card' | 'list' | 'gear' | 'mail' | 'shield';

export interface NavItem {
  href: string;
  label: string;
  icon: NavIcon;
  /** Group shown under its own small heading in the menu. */
  group: 'workspace' | 'platform';
}

const WORKSPACE: NavItem[] = [
  { href: '/app', label: 'Overview', icon: 'home', group: 'workspace' },
  { href: '/app/team', label: 'Team', icon: 'team', group: 'workspace' },
  { href: '/app/billing', label: 'Billing', icon: 'card', group: 'workspace' },
  { href: '/app/activity', label: 'Activity', icon: 'list', group: 'workspace' },
  { href: '/app/settings', label: 'Settings', icon: 'gear', group: 'workspace' },
];

/**
 * The links one person sees in the menu. The same list drives the desktop side menu
 * and the phone menu, so the two can never drift apart.
 */
export function navItems(opts: { role?: Role; demo: boolean; platformAdmin: boolean }): NavItem[] {
  const items = WORKSPACE.filter((item) => item.href !== '/app/activity' || (opts.role !== undefined && opts.role !== 'member'));
  if (opts.demo) items.push({ href: '/app/inbox', label: 'Demo inbox', icon: 'mail', group: 'workspace' });
  if (opts.platformAdmin) items.push({ href: '/admin', label: 'Admin panel', icon: 'shield', group: 'platform' });
  return items;
}

/** The current page's name for the phone top bar, from the same list the menu uses. */
export function pageTitle(pathname: string, items: NavItem[]): string {
  const exact = items.find((item) => item.href === pathname);
  if (exact) return exact.label;
  const nested = items.filter((item) => item.href !== '/app' && pathname.startsWith(`${item.href}/`)).sort((a, b) => b.href.length - a.href.length)[0];
  return nested?.label ?? 'Kickstand';
}
