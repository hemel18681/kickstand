import type { ReactNode } from 'react';
import { AppShell } from '@/components/app-shell';
import { SessionProvider } from '@/components/session';
import { TITLES } from '@/lib/titles';

// Kept out of search: signed-in, account and demo-billing pages.
export const metadata = { title: { default: TITLES['/admin'], template: '%s · Kickstand' }, robots: { index: false, follow: true } };

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <SessionProvider>
      <AppShell>{children}</AppShell>
    </SessionProvider>
  );
}
