'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { Logo } from '@/components/logo';

/** Catches an error thrown while a page renders, so the person sees a way forward instead of a blank screen. */
export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="status-page">
      <Logo />
      <main className="status-box" role="alert">
        <span className="status-code status-code-bad">Error</span>
        <h1>Something went wrong</h1>
        <p className="muted">This page hit a problem. Try again, and if it keeps happening, send us the reference below.</p>
        <div className="row" style={{ justifyContent: 'center' }}>
          <button className="btn btn-primary" onClick={reset}>
            Try again
          </button>
          <Link href="/app" className="btn">
            Go to your dashboard
          </Link>
        </div>
        {error.digest && <p className="small muted mono">Reference: {error.digest}</p>}
      </main>
    </div>
  );
}
