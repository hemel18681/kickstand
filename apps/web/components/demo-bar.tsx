'use client';

import Link from 'next/link';

/** A thin bar on the hosted demo, so nobody mistakes it for a real account or types real details. */
export function DemoBar() {
  return (
    <div className="demo-bar" role="note">
      <span>
        <b>Live demo.</b> Data is shared with other visitors and reset every night. No real email is sent and no money moves.
      </span>
      <Link href="/demo">Switch person</Link>
    </div>
  );
}
