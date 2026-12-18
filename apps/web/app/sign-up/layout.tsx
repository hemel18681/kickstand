import type { ReactNode } from 'react';
import { TITLES } from '@/lib/titles';

export const metadata = { title: TITLES['/sign-up'] };

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
