import Link from 'next/link';
import { Logo } from '@/components/logo';

const REPO_URL = process.env.NEXT_PUBLIC_REPO_URL;

/** The header on the public pages (landing, demo, privacy, terms). */
export function SiteHeader({ home = false }: { home?: boolean }) {
  return (
    <header className="site-head">
      <Logo />
      <nav className="site-nav" aria-label="Main">
        <a href={home ? '#features' : '/#features'} className="nav-optional">
          Features
        </a>
        <a href={home ? '#pricing' : '/#pricing'} className="nav-optional">
          Pricing
        </a>
        <a href={home ? '#faq' : '/#faq'} className="nav-optional">
          FAQ
        </a>
        <Link href="/sign-in">Sign in</Link>
        <Link href="/sign-up" className="btn btn-primary">
          Start free
        </Link>
      </nav>
    </header>
  );
}

/** The footer on the public pages. The code link only shows when NEXT_PUBLIC_REPO_URL is set, so a private repo never leads visitors to a 404. */
export function SiteFooter() {
  return (
    <footer className="section site-foot" style={{ paddingTop: 32, paddingBottom: 48, borderTop: '1px solid var(--line)' }}>
      <div className="stack" style={{ gap: 8 }}>
        <Logo />
        <p className="small muted">Open-source SaaS starter. NestJS, Next.js, Postgres and Stripe.</p>
      </div>
      <nav className="foot-links small" aria-label="Footer">
        <Link href="/privacy">Privacy</Link>
        <Link href="/terms">Terms</Link>
        {REPO_URL && <a href={REPO_URL}>Source code</a>}
        <Link href="/sign-in">Sign in</Link>
      </nav>
    </footer>
  );
}
