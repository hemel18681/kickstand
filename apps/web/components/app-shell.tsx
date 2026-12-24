'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { api } from '@/lib/api';
import { planLabel, roleLabel } from '@/lib/format';
import { activeItem, navItems, pageTitle } from '@/lib/nav';
import { useConfig } from './config';
import { DemoBar } from './demo-bar';
import { Logo } from './logo';
import { useSession } from './session';
import { Avatar, EmptyState, PageLoader } from './ui';
import { SuspendedBanner, VerifyBanner } from './verify-banner';

const paths: Record<string, ReactNode> = {
  home: (
    <>
      <path d="M3 11l9-7 9 7" />
      <path d="M5 10v10h14V10" />
    </>
  ),
  team: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5" />
      <path d="M16 4.6a3.5 3.5 0 010 6.8M18 14.8c2 .8 3.2 2.5 3.6 5.2" />
    </>
  ),
  card: (
    <>
      <rect x="2.5" y="5" width="19" height="14" rx="2.5" />
      <path d="M2.5 10h19M6.5 15h4" />
    </>
  ),
  list: <path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01" />,
  gear: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1L7 17M17 7l2.1-2.1" />
    </>
  ),
  shield: <path d="M12 3l8 3v6c0 4.5-3.4 8.2-8 9-4.6-.8-8-4.5-8-9V6z" />,
  out: <path d="M14 4h4a2 2 0 012 2v12a2 2 0 01-2 2h-4M10 16l4-4-4-4M14 12H4" />,
  mail: <path d="M4 6h16v12H4zM4 7l8 6 8-6" />,
  code: <path d="M8 7l-5 5 5 5M16 7l5 5-5 5M13.5 4l-3 16" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
};

export function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths[name]}
    </svg>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { me, workspace, selectWorkspace } = useSession();
  const config = useConfig();
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);
  const items = navItems({ role: workspace?.role, inbox: config.inbox, platformAdmin: me.user.isPlatformAdmin });
  const title = pageTitle(pathname, items);
  // A platform admin who belongs to no workspace has nothing to see on the overview: the admin panel is their home.
  const adminHome = !workspace && me.user.isPlatformAdmin && pathname === '/app';
  const workspacePage = pathname.startsWith('/app') && !pathname.startsWith('/app/inbox');

  useEffect(() => {
    if (adminHome) router.replace('/admin');
  }, [adminHome, router]);

  // A link press changes the page: close the phone menu so the new page is what they see.
  useEffect(() => setMenuOpen(false), [pathname]);

  // While the phone menu is open: Escape closes it, the page behind can't scroll,
  // and focus moves into the menu, then back to the Menu button when it closes.
  useEffect(() => {
    if (!menuOpen) return;
    const button = menuButton.current;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.body.classList.add('menu-open');
    panel.current?.querySelector<HTMLElement>('a, select, button')?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.classList.remove('menu-open');
      button?.focus();
    };
  }, [menuOpen]);

  async function signOut() {
    await api('/auth/sign-out', { method: 'POST' }).catch(() => undefined);
    window.localStorage.removeItem('kickstand.workspace');
    router.replace('/sign-in?signed-out=1');
  }

  if (adminHome) return <PageLoader label="Opening the admin panel" />;

  return (
    <div className="shell" data-menu={menuOpen ? 'open' : 'closed'}>
      {config.publicDemo && <DemoBar email={me.user.email} />}
      <header className="topbar">
        <Logo href="/app" />
        <span className="topbar-title" aria-hidden="true">
          {title}
        </span>
        <button ref={menuButton} type="button" className="btn btn-sm menu-button" aria-expanded={menuOpen} aria-controls="main-menu" onClick={() => setMenuOpen((open) => !open)}>
          <Icon name={menuOpen ? 'close' : 'menu'} />
          {menuOpen ? 'Close' : 'Menu'}
        </button>
      </header>
      {menuOpen && <div className="scrim" aria-hidden="true" onClick={() => setMenuOpen(false)} />}
      {/* The side menu and the page share their own row, so the demo bar above keeps its natural height on short pages. */}
      <div className="shell-body">
        <nav ref={panel} id="main-menu" className="sidebar" aria-label="Main">
          <div className="brand">
            <Logo href="/app" />
          </div>
          {me.workspaces.length > 0 && (
            <div className="workspace-select">
              <label>
                <span className="sr-only">Workspace</span>
                {/* Names only, so long ones fit; the role and plan of the chosen one show underneath. */}
                <select value={workspace?.id} onChange={(e) => selectWorkspace(e.target.value)} title={workspace?.name}>
                  {me.workspaces.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </label>
              {workspace && (
                <span className="small muted workspace-meta">
                  {roleLabel(workspace.role)} · {planLabel(workspace.plan)}
                  {workspace.suspended && ' · Suspended'}
                </span>
              )}
            </div>
          )}
          {items.map((item, i) => (
            <Fragment key={item.href}>
              {item.group === 'platform' && items[i - 1]?.group !== 'platform' && <div className="nav-label">Platform</div>}
              <Link href={item.href} className="nav-link" aria-current={activeItem(pathname, items)?.href === item.href ? 'page' : undefined}>
                <Icon name={item.icon} />
                {item.label}
              </Link>
            </Fragment>
          ))}
          <div className="me">
            <Avatar name={me.user.name} src={me.user.avatarUrl} accent />
            <div className="who">
              <b>{me.user.name}</b>
              <span>{me.user.email}</span>
            </div>
            <button type="button" className="btn btn-sm icon-button" aria-label="Sign out" title="Sign out" onClick={signOut}>
              <Icon name="out" />
            </button>
          </div>
        </nav>
        <main className="content" id="main">
          <div className="content-inner">
            {workspacePage && <VerifyBanner />}
            {workspacePage && workspace?.suspended && <SuspendedBanner />}
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}

/** Shown on workspace screens when the person belongs to none (they left or were removed). */
export function NoWorkspace() {
  return (
    <section className="card card-flush">
      <EmptyState
        title="You're not in a workspace yet"
        action={
          <Link href="/app/settings?tab=workspace" className="btn btn-primary">
            Create a workspace
          </Link>
        }
      >
        Create one in Settings, or ask a teammate to send you an invitation.
      </EmptyState>
    </section>
  );
}
