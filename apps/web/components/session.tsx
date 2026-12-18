'use client';

import { usePathname, useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, ApiError } from '@/lib/api';
import { PageLoader } from './ui';
import type { Me, Workspace } from '@/lib/types';

interface Session {
  me: Me;
  workspace: Workspace | undefined;
  selectWorkspace: (id: string) => void;
  refresh: () => Promise<void>;
}

const SessionContext = createContext<Session | null>(null);
const STORAGE_KEY = 'kickstand.workspace';

/**
 * Loads the signed-in person once for every screen under /app and /admin.
 * Signed out: sends them to /sign-in and brings them back afterwards.
 */
export function SessionProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [me, setMe] = useState<Me>();
  const [workspaceId, setWorkspaceId] = useState<string>();
  const [failed, setFailed] = useState<string>();

  const refresh = useCallback(async () => {
    try {
      const next = await api<Me>('/auth/me');
      setMe(next);
      setWorkspaceId((current) => {
        const stored = current ?? window.localStorage.getItem(STORAGE_KEY) ?? undefined;
        return next.workspaces.some((w) => w.id === stored) ? stored : next.workspaces[0]?.id;
      });
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        router.replace(`/sign-in?next=${encodeURIComponent(pathname)}`);
      } else {
        setFailed(e instanceof Error ? e.message : 'Could not load your account.');
      }
    }
  }, [router, pathname]);

  useEffect(() => {
    void refresh();
    // Only on first load; screens call refresh() after changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectWorkspace = useCallback((id: string) => {
    window.localStorage.setItem(STORAGE_KEY, id);
    setWorkspaceId(id);
  }, []);

  const value = useMemo<Session | null>(
    () => (me ? { me, workspace: me.workspaces.find((w) => w.id === workspaceId), selectWorkspace, refresh } : null),
    [me, workspaceId, selectWorkspace, refresh],
  );

  if (failed) {
    return (
      <div className="status-page">
        <main className="status-box" role="alert">
          <span className="status-code status-code-bad">Error</span>
          <h1>We couldn&apos;t load your account</h1>
          <p className="muted">{failed}</p>
          <div className="row" style={{ justifyContent: 'center' }}>
            <button className="btn btn-primary" onClick={() => window.location.reload()}>
              Try again
            </button>
          </div>
        </main>
      </div>
    );
  }
  if (!value) return <PageLoader label="Loading your workspace" />;
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): Session {
  const s = useContext(SessionContext);
  if (!s) throw new Error('useSession must be used inside SessionProvider');
  return s;
}
