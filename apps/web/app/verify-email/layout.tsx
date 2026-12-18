import type { ReactNode } from 'react';
import { TITLES } from '@/lib/titles';

export const metadata = { title: TITLES['/verify-email'] };

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
