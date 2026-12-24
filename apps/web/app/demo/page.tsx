'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useConfig, useConfigLoaded } from '@/components/config';
import { SiteFooter, SiteHeader } from '@/components/site';
import { Avatar, ErrorNote, Loading, useAction } from '@/components/ui';
import { api } from '@/lib/api';
import { DEMO_PEOPLE } from '@/lib/demo';
import type { Me } from '@/lib/types';

/** One-click sign-in as each seeded person. Only on a server started with PUBLIC_DEMO=true. */
export default function DemoPage() {
  const config = useConfig();
  const loaded = useConfigLoaded();
  const router = useRouter();
  const action = useAction();
  const [who, setWho] = useState('');
  // Who is signed in already, if anyone: picking a person replaces that session, so say so first.
  const [me, setMe] = useState<Me | null>();

  useEffect(() => {
    api<Me>('/auth/me')
      .then(setMe)
      .catch(() => setMe(null));
  }, []);

  async function signInAs(email: string) {
    setWho(email);
    if (await action.run(() => api('/auth/demo-sign-in', { body: { email } }))) {
      router.replace(email.startsWith('founder@') ? '/admin' : '/app');
    }
  }

  return (
    <>
      <SiteHeader />
      <main id="main" className="section site-main stack" style={{ gap: 24, paddingBottom: 80, maxWidth: 960 }}>
        <div className="stack" style={{ gap: 8 }}>
          <h1>Live demo</h1>
          {config.publicDemo && (
            <p className="lede">Pick a person to sign in as. Nothing here is real: the data is reset from time to time, no email goes out and checkout is simulated.</p>
          )}
        </div>
        {!loaded ? (
          <Loading />
        ) : !config.publicDemo ? (
          <div className="card stack" style={{ gap: 10 }}>
            <h2>The demo isn&apos;t switched on here</h2>
            <p className="muted">
              This server isn&apos;t running in public demo mode. Run <code>npm run seed</code> and sign in with one of the sample accounts, or start the API with
              PUBLIC_DEMO=true.
            </p>
            <Link className="btn" style={{ alignSelf: 'flex-start' }} href="/sign-in">
              Go to sign in
            </Link>
          </div>
        ) : (
          <>
            {me && (
              <div className="notice notice-info signed-in-note" role="status">
                <span>
                  You&apos;re signed in as <b>{me.user.name}</b> ({me.user.email}). Picking a person below signs you out of this account.
                </span>
                <Link className="btn btn-sm" href={me.workspaces.length === 0 && me.user.isPlatformAdmin ? '/admin' : '/app'}>
                  Back to your workspace
                </Link>
              </div>
            )}
            <ErrorNote error={action.error} />
            <div className="demo-people">
              {DEMO_PEOPLE.map((p) => (
                <div key={p.email} className="card stack" style={{ gap: 12 }}>
                  <div className="person">
                    <Avatar name={p.name} />
                    <span>
                      <b>{p.name}</b>
                      <span className="small muted">{p.label}</span>
                    </span>
                  </div>
                  <p className="small muted">{p.tryThis}</p>
                  <button className="btn btn-primary" onClick={() => signInAs(p.email)} disabled={action.busy}>
                    {action.busy && who === p.email ? 'Signing in…' : `Sign in as ${p.name.split(' ')[0]}`}
                  </button>
                </div>
              ))}
            </div>
          </>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
