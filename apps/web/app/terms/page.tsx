import { SiteFooter, SiteHeader } from '@/components/site';

export const metadata = { title: 'Terms', description: 'The terms for using this Kickstand server.' };

/** A starting point for real terms. Whoever runs this app should review them with their own lawyer. */
export default function TermsPage() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="section site-main prose" style={{ paddingBottom: 80 }}>
        <h1>Terms</h1>
        <p className="muted">A plain-language template that ships with Kickstand. If you run this app for customers, replace it with your own terms.</p>
        <h2>Your account</h2>
        <p>Keep your password and recovery codes safe. You&apos;re responsible for what happens in workspaces you own, including who you invite.</p>
        <h2>Plans and billing</h2>
        <ul>
          <li>Paid plans are billed monthly per workspace, in advance, through Stripe.</li>
          <li>Moving to a bigger plan charges the difference for the rest of the month. Moving to a smaller one gives a credit on the next invoice.</li>
          <li>A cancelled plan stays until the end of the month you paid for, then the workspace moves to Free.</li>
        </ul>
        <h2>Fair use</h2>
        <p>Don&apos;t use the service to break the law, send spam or attack other systems. We may suspend a workspace that does, and its members will see why.</p>
        <h2>Ending</h2>
        <p>You can delete a workspace or your account at any time in Settings. Deleted data can&apos;t be brought back.</p>
        <h2>No warranty</h2>
        <p>The software is provided as is, under the MIT license.</p>
      </main>
      <SiteFooter />
    </>
  );
}
