import type { ReactNode } from 'react';
import { TITLES } from '@/lib/titles';

// Kept out of search: signed-in, account and demo-billing pages.
export const metadata = { title: TITLES['/verify-email'], robots: { index: false, follow: true } };

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
