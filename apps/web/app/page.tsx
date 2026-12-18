import Link from 'next/link';
import { Logo } from '@/components/logo';
import { money } from '@/lib/format';
import { PRICING } from '@/lib/plans';

const FEATURES = [
  { title: 'Workspaces and roles', body: 'Owners, admins and members, with the rules enforced on the server. The last owner can never be removed by accident.' },
  { title: 'Invitations that just work', body: 'Invite by email, see who is still pending, revoke with one click. Seats count pending invites so nobody goes over the plan.' },
  { title: 'Stripe billing', body: 'Checkout, the customer portal and signed webhooks, handled once and in order. Failed payments show up in the app, not just in Stripe.' },
  { title: 'Audit log', body: 'Every change to members, roles, plans and settings is recorded with who did it and when.' },
  { title: 'Admin panel', body: 'See every workspace, its plan and owner, and suspend one when you need to. Only listed platform admins get in.' },
  { title: 'Ready to ship', body: 'Secure cookie sessions, CSRF and rate limits, Docker images, CI, and a Terraform draft for AWS when you outgrow the free tier.' },
];

const FAQ = [
  { q: 'Can I run it for free?', a: 'Yes. It runs locally with no accounts at all, and the hosted demo uses free tiers: Vercel for the web app, Render for the API, Neon for Postgres and Stripe in test mode.' },
  { q: 'What happens when I hit my seat limit?', a: 'New invitations are refused with a clear message and a link to upgrade. Nobody already in the workspace loses access.' },
  { q: 'Can someone see another workspace by guessing its id?', a: 'No. Every workspace route checks membership first and answers "not found" for anyone outside it.' },
  { q: 'Is my card stored here?', a: 'No. Stripe Checkout and the Stripe customer portal handle all card details; this app only stores Stripe ids.' },
];

export default function Home() {
  return (
    <>
      <header className="site-head">
        <Logo />
        <nav className="site-nav" aria-label="Main">
          <a href="#features" className="nav-optional">Features</a>
          <a href="#pricing" className="nav-optional">Pricing</a>
          <a href="#faq" className="nav-optional">FAQ</a>
          <Link href="/sign-in">Sign in</Link>
          <Link href="/sign-up" className="btn btn-primary">
            Start free
          </Link>
        </nav>
      </header>

      <main>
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
          <div className="grid">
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
            <p className="muted">Seats include pending invitations. Change or cancel any time.</p>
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
                <Link href="/sign-up" className={p.id === 'pro' ? 'btn btn-primary btn-block' : 'btn btn-block'}>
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

      <footer className="section row" style={{ justifyContent: 'space-between', alignItems: 'center', paddingTop: 32, paddingBottom: 48, borderTop: '1px solid var(--line)' }}>
        <Logo />
        <p className="small muted">Open-source SaaS starter. NestJS, Next.js, Postgres and Stripe.</p>
      </footer>
    </>
  );
}
