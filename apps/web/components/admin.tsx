'use client';

import Link from 'next/link';

/** What someone who isn't on the platform team sees under /admin. */
export function AdminOnly() {
  return (
    <div className="card stack" style={{ gap: 10 }}>
      <h2>This page is for the Kickstand team</h2>
      <p className="muted">The admin panel shows every workspace on this server, so only platform admins can open it.</p>
      <Link className="btn" style={{ alignSelf: 'flex-start' }} href="/app">
        Back to your workspace
      </Link>
    </div>
  );
}

export const PLAN_CHIP = { free: 'chip', pro: 'chip chip-acc', business: 'chip chip-ok' } as const;
export const planTitle = (p: string) => p[0].toUpperCase() + p.slice(1);
