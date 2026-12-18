'use client';

import './globals.css';

/** Last resort when the root layout itself fails. It renders its own html and body. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body>
        <div className="status-page">
          <main className="status-box" role="alert">
            <span className="status-code status-code-bad">Error</span>
            <h1>Kickstand couldn&apos;t load</h1>
            <p className="muted">Something went wrong before the page could start. Try again in a moment.</p>
            <div className="row" style={{ justifyContent: 'center' }}>
              <button className="btn btn-primary" onClick={reset}>
                Try again
              </button>
            </div>
            {error.digest && <p className="small muted mono">Reference: {error.digest}</p>}
          </main>
        </div>
      </body>
    </html>
  );
}
