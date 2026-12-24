'use client';

import Link from 'next/link';
import { isSeededPerson } from '@/lib/demo';

/**
 * A thin bar on the hosted demo, so nobody mistakes it for a real account or types real details.
 * Signed in as a sample person: the full note and a way to switch person.
 * Signed in with your own account: a short note only, since switching would sign you out of it.
 */
export function DemoBar({ email }: { email: string }) {
  if (!isSeededPerson(email)) {
    return (
      <div className="demo-bar" role="note">
        <span>
          <b>Demo site.</b> Data resets every night.
        </span>
      </div>
    );
  }
  return (
    <div className="demo-bar" role="note">
      <span>
        <b>Live demo.</b> Data is shared with other visitors and reset every night. No real email is sent and no money moves.
      </span>
      <Link href="/demo">Switch person</Link>
    </div>
  );
}
