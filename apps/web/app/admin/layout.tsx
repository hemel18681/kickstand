import type { ReactNode } from 'react';
import { AppShell } from '@/components/app-shell';
import { SessionProvider } from '@/components/session';
import { TITLES } from '@/lib/titles';

export const metadata = { title: { default: TITLES['/admin'], template: '%s · Kickstand' } };

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <SessionProvider>
      <AppShell>{children}</AppShell>
    </SessionProvider>
  );
}
