'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { AdminOnly, PLAN_CHIP, planTitle } from '@/components/admin';
import { useSession } from '@/components/session';
import { Avatar, ErrorNote, Loading, PageHead, useLoad } from '@/components/ui';
import { api } from '@/lib/api';
import { formatDate, roleLabel, timeAgo } from '@/lib/format';
import type { AdminUserDetail } from '@/lib/types';

export default function AdminPersonPage() {
  const { me } = useSession();
  const { id } = useParams<{ id: string }>();
  const allowed = me.user.isPlatformAdmin;
  const person = useLoad(() => (allowed ? api<AdminUserDetail>(`/admin/users/${id}`) : Promise.resolve(undefined)), [allowed, id]);

  if (!allowed) return <AdminOnly />;
  const u = person.data;

  return (
    <div className="stack" style={{ gap: 24 }}>
      <Link className="back-link" href="/admin?tab=people">
        ← All people
      </Link>
      <ErrorNote error={person.error} />
      {!u ? (
        !person.error && <Loading />
      ) : (
        <>
          <div className="row" style={{ alignItems: 'center', gap: 16 }}>
            <Avatar name={u.name} size={56} />
            <PageHead eyebrow="Person" title={u.name}>
              {u.email} {u.platformAdmin && <span className="chip chip-acc">Platform admin</span>}
            </PageHead>
          </div>
          <div className="split">
            <section className="main card card-flush">
              <div className="card-head">
                <h2>Workspaces</h2>
              </div>
              {u.workspaces.length === 0 ? (
                <p className="small muted" style={{ padding: '0 20px 20px' }}>
                  Not in any workspace.
                </p>
              ) : (
                <ul className="list" style={{ padding: '0 20px' }}>
                  {u.workspaces.map((w) => (
                    <li key={w.id}>
                      <span style={{ flex: 1 }}>
                        <Link href={`/admin/workspaces/${w.id}`}>
                          <b>{w.name}</b>
                        </Link>
                      </span>
                      <span className="chip">{roleLabel(w.role)}</span>
                      <span className={PLAN_CHIP[w.plan]}>{planTitle(w.plan)}</span>
                      {w.suspended && <span className="chip chip-warn">Suspended</span>}
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <aside className="side">
              <section className="card stack" style={{ gap: 10 }}>
                <h2>Sign-in</h2>
                <dl className="facts">
                  <dt>Email</dt>
                  <dd>{u.verified ? 'Confirmed' : 'Not confirmed'}</dd>
                  <dt>Two-step</dt>
                  <dd>{u.twoFactor ? 'On' : 'Off'}</dd>
                  <dt>Signed in on</dt>
                  <dd>{u.activeSessions === 1 ? '1 device' : `${u.activeSessions} devices`}</dd>
                  <dt>Last seen</dt>
                  <dd>{u.lastSeenAt ? timeAgo(u.lastSeenAt) : 'Never'}</dd>
                  <dt>Joined</dt>
                  <dd>{formatDate(u.createdAt)}</dd>
                </dl>
              </section>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}
