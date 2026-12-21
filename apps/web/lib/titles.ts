/**
 * The browser tab title for each page, shown as "<title> · Kickstand".
 * Menu pages use the same words as their menu link (a test checks this).
 */
export const TITLES = {
  '/sign-in': 'Sign in',
  '/sign-up': 'Create your account',
  '/forgot-password': 'Reset your password',
  '/reset-password': 'Choose a new password',
  '/verify-email': 'Confirm your email',
  '/invite': 'Invitation',
  '/app': 'Overview',
  '/app/team': 'Team',
  '/app/billing': 'Billing',
  '/app/activity': 'Activity',
  '/app/settings': 'Settings',
  '/app/developers': 'Developers',
  '/app/inbox': 'Inbox',
  '/admin': 'Admin panel',
  '/admin/workspaces': 'Workspace details',
  '/admin/people': 'Person details',
  '/demo': 'Live demo',
  '/privacy': 'Privacy',
  '/terms': 'Terms',
  '/fake-checkout': 'Demo checkout',
  '/fake-portal': 'Demo billing portal',
} as const;

export type TitledRoute = keyof typeof TITLES;
