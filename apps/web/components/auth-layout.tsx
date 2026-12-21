'use client';

import type { ReactNode } from 'react';
import { useConfig } from './config';
import { Logo } from './logo';

/**
 * The frame for sign-in, sign-up and the other signed-out pages. The side panel with the
 * product pitch only shows where it helps (sign-in and sign-up), and never mentions a test
 * card when the server runs the offline billing demo.
 */
export function AuthLayout({ children, side = false }: { children: ReactNode; side?: boolean }) {
  const config = useConfig();
  return (
    <div className={side ? 'auth' : 'auth auth-single'}>
      <div className="auth-main">
        <Logo />
        <main className="center" id="main">
          <div className="box">{children}</div>
        </main>
        <p className="small muted">Protected by rate limits, secure sessions and optional two-step sign-in.</p>
      </div>
      {side && (
        <aside className="auth-side" aria-label="About Kickstand">
          <div className="stack" style={{ gap: 16, maxWidth: 460 }}>
            {config.publicDemo && (
              <span className="chip" style={{ alignSelf: 'flex-start', background: 'rgba(255,255,255,.12)', color: '#f6f5f1' }}>
                Live demo
              </span>
            )}
            <h2 style={{ fontSize: 32 }}>Your team, your plan, one place.</h2>
            <p style={{ fontSize: 16 }}>Invite people, give them the right role, change plans and see every change in the activity log.</p>
          </div>
          <ul className="side-points">
            <li>Owners, admins and members, checked on the server</li>
            <li>
              {config.billingProvider === 'fake'
                ? 'Billing runs in offline demo mode here: checkout is simulated and nothing is charged'
                : 'Billing through Stripe Checkout and the Stripe customer portal'}
            </li>
            <li>API keys, webhooks and an admin panel built in</li>
          </ul>
        </aside>
      )}
    </div>
  );
}
