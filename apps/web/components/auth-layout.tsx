import type { ReactNode } from 'react';
import { Logo } from './logo';
import { DEMO_MODE as DEMO } from '@/lib/demo';


export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="auth">
      <div className="auth-main">
        <Logo />
        <div className="center">
          <div className="box">{children}</div>
        </div>
        <p className="small muted">Protected by rate limits and secure, HTTP-only sessions.</p>
      </div>
      <aside className="auth-side">
        {DEMO ? (
          <>
            <div className="stack" style={{ gap: 16, maxWidth: 460 }}>
              <span className="chip" style={{ alignSelf: 'flex-start', background: 'rgba(255,255,255,.12)', color: '#f6f5f1' }}>
                Live demo
              </span>
              <h2 style={{ fontSize: 32 }}>Try it as Maya, the owner of a five-person studio.</h2>
              <p style={{ fontSize: 16 }}>
                Invite a teammate, change a role, upgrade with Stripe&apos;s test card, then open the activity log to see every step recorded.
              </p>
            </div>
            <dl>
              <dt>Owner</dt>
              <dd>maya@northwind.example</dd>
              <dt>Platform admin</dt>
              <dd>founder@kickstand.dev</dd>
              <dt>Password</dt>
              <dd>kickstand-demo-1</dd>
              <dt>Test card</dt>
              <dd>4242 4242 4242 4242</dd>
            </dl>
          </>
        ) : (
          <div className="stack" style={{ gap: 16, maxWidth: 460 }}>
            <h2 style={{ fontSize: 32 }}>Your team, your plan, one place.</h2>
            <p style={{ fontSize: 16 }}>Invite people, give them the right role and manage billing without leaving the app.</p>
          </div>
        )}
      </aside>
    </div>
  );
}
