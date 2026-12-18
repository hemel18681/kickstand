import type { ReactNode } from 'react';
import { AppShell } from '@/components/app-shell';
import { SessionProvider } from '@/components/session';
import { TITLES } from '@/lib/titles';

// The dashboard's own title, and the pattern every page under /app uses for its title.
export const metadata = { title: { default: TITLES['/app'], template: '%s · Kickstand' } };

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <SessionProvider>
      <AppShell>{children}</AppShell>
    </SessionProvider>
  );
}
