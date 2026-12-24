/**
 * The people the demo seed creates (apps/api/src/demo.ts). The hosted demo signs in as them with
 * one click; locally the sign-in page offers to fill their email after `npm run seed`.
 * A test keeps this list in step with the API's.
 */
export const DEMO_PEOPLE = [
  { email: 'maya@northwind.example', name: 'Maya Chen', label: 'Owner of Northwind Studio', tryThis: 'Invite someone, change the plan, then read the activity log.' },
  { email: 'tomas@northwind.example', name: 'Tomás Ortega', label: 'Admin of Northwind Studio', tryThis: 'Manage the team. Billing stays with the owner.' },
  { email: 'priya@northwind.example', name: 'Priya Natarajan', label: 'Member of Northwind Studio', tryThis: 'See what a member can and can’t do.' },
  { email: 'founder@kickstand.dev', name: 'Demo Founder', label: 'Platform admin', tryThis: 'Open the admin panel, look at a workspace, suspend it.' },
] as const;

/** The seed's shared password. Only ever used against seeded demo data. */
export const DEMO_PASSWORD = 'kickstand-demo-1';

/**
 * Every account the demo seed creates, including the ones the picker doesn't offer.
 * Anyone else on a hosted demo signed up with their own account. A test keeps this in step with the API.
 */
export const SEEDED_EMAILS = [
  'maya@northwind.example',
  'tomas@northwind.example',
  'priya@northwind.example',
  'sam@northwind.example',
  'lena@brightside.example',
  'founder@kickstand.dev',
] as const;

/** True for the seeded sample people, false for someone signed in with their own account. */
export function isSeededPerson(email: string | null | undefined): boolean {
  return !!email && (SEEDED_EMAILS as readonly string[]).includes(email.trim().toLowerCase());
}
