import Link from 'next/link';
import { Logo } from '@/components/logo';

export const metadata = { title: 'Page not found' };

export default function NotFound() {
  return (
    <div className="status-page">
      <Logo />
      <main className="status-box">
        <span className="status-code">404</span>
        <h1>We can&apos;t find that page</h1>
        <p className="muted">The link may be old or mistyped. Nothing on your account has changed.</p>
        <div className="row" style={{ justifyContent: 'center' }}>
          <Link href="/app" className="btn btn-primary">
            Go to your dashboard
          </Link>
          <Link href="/" className="btn">
            Home page
          </Link>
        </div>
      </main>
    </div>
  );
}
