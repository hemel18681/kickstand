import Link from 'next/link';
import { SiteFooter, SiteHeader } from '@/components/site';
import { money } from '@/lib/format';
import { PRICING } from '@/lib/plans';

const FEATURES = [
  { title: 'Workspaces and roles', body: 'Owners, admins and members, with the rules checked on the server. The last owner can never be removed by accident, and ownership can be handed over.' },
  { title: 'Invitations that just work', body: 'Invite by email, resend or copy the link, see when it runs out. Seats count pending invitations so nobody goes over the plan.' },
  { title: 'Stripe billing', body: 'Checkout, plan changes with a price preview, cancel at the end of the period, invoices and the card on file. Failed payments show in the app.' },
  { title: 'Activity log', body: 'Every change to members, roles, plans and settings, with who did it and when. Filter, search and download it as CSV.' },
  { title: 'Security built in', body: 'Two-step sign-in with recovery codes, a list of signed-in devices, rate limits on sign-in and secure cookie sessions.' },
  { title: 'For developers', body: 'API keys for your scripts and signed webhooks for your tools, plus an admin panel to see and suspend any workspace.' },
];

const FAQ = [
  {
    q: 'Can I run it for free?',
    a: 'Yes. It runs on your own computer with no accounts at all: Postgres runs inside the app, email lands in a local inbox and billing has an offline mode. To put it online you can use free tiers such as Vercel, Render and Neon with Stripe in test mode.',
  },
  { q: 'Is there a live demo?', a: 'The code includes a demo mode with sample workspaces and one-click sign-in. A public hosted demo is coming soon; until then, run it locally in a few minutes.' },
  { q: 'What happens when I hit my seat limit?', a: 'New invitations are refused with a clear message and a link to a bigger plan. Nobody already in the workspace loses access.' },
  { q: 'Can someone see another workspace by guessing its id?', a: 'No. Every workspace route checks membership first and answers "not found" for anyone outside it.' },
  { q: 'Is my card stored here?', a: 'No. Stripe Checkout and the Stripe customer portal handle all card details; this app only keeps Stripe ids and the last four digits to show you.' },
];

export default function Home() {
  return (
    <>
      <SiteHeader home />

      <main id="main">
        <section className="section hero">
          <div className="stack" style={{ flex: '1 1 460px', gap: 24 }}>
            <span className="chip chip-acc" style={{ alignSelf: 'flex-start' }}>
              Multi-tenant SaaS starter
            </span>
            <h1>Teams, roles and billing, done properly.</h1>
            <p className="lede">
              Kickstand gives a new SaaS product the parts every customer expects on day one: workspaces, invitations, roles, Stripe billing, an audit log and an admin panel.
            </p>
            <div className="row" style={{ alignItems: 'center' }}>
              <Link href="/sign-up" className="btn btn-primary">
                Create a workspace
              </Link>
              <a href="#pricing" className="btn">
                See pricing
              </a>
            </div>
            <p className="small muted">No card needed for the Free plan.</p>
          </div>
          <div className="card" style={{ flex: '1 1 420px' }} aria-hidden="true">
            <div className="stack" style={{ gap: 14 }}>
              <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                <b>Northwind Studio</b>
                <span className="chip chip-acc">Pro</span>
              </div>
              <div className="stat">
                <span className="small muted">Seats used</span>
                <span className="value">5 of 10</span>
              </div>
              <div className="meter">
                <span style={{ width: '50%' }} />
              </div>
              <ul className="list">
                <li>
                  <span className="avatar avatar-acc">MC</span>
                  <span style={{ flex: 1 }}>Maya Chen</span>
                  <span className="chip">Owner</span>
                </li>
                <li>
                  <span className="avatar">TO</span>
                  <span style={{ flex: 1 }}>Tomás Ortega</span>
                  <span className="chip">Admin</span>
                </li>
                <li>
                  <span className="avatar">PN</span>
                  <span style={{ flex: 1 }}>Priya Natarajan</span>
                  <span className="chip">Member</span>
                </li>
              </ul>
            </div>
          </div>
        </section>

        <section id="features" className="section stack" style={{ gap: 32, paddingBottom: 80 }}>
          <h2 className="section-title">Everything around your product, already built</h2>
          <div className="feature-grid">
            {FEATURES.map((f) => (
              <div key={f.title} className="card">
                <h3>{f.title}</h3>
                <p className="muted" style={{ marginTop: 8 }}>
                  {f.body}
                </p>
              </div>
            ))}
          </div>
        </section>

        <section id="pricing" className="section stack" style={{ gap: 32, paddingBottom: 80 }}>
          <div className="stack" style={{ gap: 8 }}>
            <h2 className="section-title">Simple pricing per workspace</h2>
            <p className="muted">Seats include pending invitations. Change plans any time; a cancelled plan runs to the end of the month you paid for.</p>
          </div>
          <div className="tiers">
            {PRICING.map((p) => (
              <div key={p.id} className={p.id === 'pro' ? 'tier featured' : 'tier'}>
                <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                  <h3>{p.name}</h3>
                  {p.id === 'pro' && <span className="chip chip-acc">Most teams</span>}
                </div>
                <div>
                  <span className="price">{money(p.priceMonthly)}</span>
                  <span className="muted"> / month</span>
                </div>
                <ul className="checks">
                  <li>Up to {p.seats} seats</li>
                  {p.features.map((f) => (
                    <li key={f}>{f}</li>
                  ))}
                </ul>
                <Link href={p.id === 'free' ? '/sign-up' : `/sign-up?plan=${p.id}`} className={p.id === 'pro' ? 'btn btn-primary btn-block' : 'btn btn-block'}>
                  {p.priceMonthly === 0 ? 'Start free' : `Start with ${p.name}`}
                </Link>
              </div>
            ))}
          </div>
        </section>

        <section id="faq" className="section stack" style={{ gap: 24, paddingBottom: 80, maxWidth: 840 }}>
          <h2 className="section-title">Questions</h2>
          {FAQ.map((f) => (
            <details key={f.q} className="card">
              <summary>
                <b>{f.q}</b>
              </summary>
              <p className="muted" style={{ marginTop: 10 }}>
                {f.a}
              </p>
            </details>
          ))}
        </section>
      </main>

      <SiteFooter />
    </>
  );
}
