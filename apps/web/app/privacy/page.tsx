import { SiteFooter, SiteHeader } from '@/components/site';

export const metadata = { title: 'Privacy', description: 'What Kickstand stores about you and why.' };

/** A starting point for a real policy. Whoever runs this app should review it with their own lawyer. */
export default function PrivacyPage() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="section site-main prose" style={{ paddingBottom: 80 }}>
        <h1>Privacy</h1>
        <p className="muted">A plain-language template that ships with Kickstand. If you run this app for customers, replace it with your own policy.</p>
        <h2>What we keep</h2>
        <ul>
          <li>Your name, email address, an optional profile photo and a hash of your password. We never store the password itself.</li>
          <li>The workspaces you belong to, your role in each, and invitations you send or receive.</li>
          <li>Where you are signed in: browser, rough device and IP address, so you can sign out a lost device.</li>
          <li>An activity log of changes to members, roles, plans and settings, kept for the life of the workspace.</li>
          <li>For paid plans, Stripe ids and the last four digits of the card. Card numbers stay with Stripe.</li>
        </ul>
        <h2>Why</h2>
        <p>To sign you in, keep each workspace private to its members, bill for paid plans and show owners what changed and who changed it.</p>
        <h2>Who else sees it</h2>
        <ul>
          <li>Other members of a workspace see your name, email and role in it.</li>
          <li>Stripe processes payments. Our email provider delivers sign-up, reset and invitation emails.</li>
          <li>The team that runs this server can see workspaces and people in the admin panel to support you and stop abuse.</li>
        </ul>
        <h2>Your choices</h2>
        <ul>
          <li>Change your name and photo, turn on two-step sign-in and sign out devices in Settings.</li>
          <li>Delete your account in Settings. Workspaces you own must be handed over or deleted first.</li>
        </ul>
        <h2>Cookies</h2>
        <p>One cookie keeps you signed in. There are no advertising or tracking cookies.</p>
      </main>
      <SiteFooter />
    </>
  );
}
