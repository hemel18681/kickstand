import Link from 'next/link';
import { Mark } from './mark';

export function Logo({ href = '/' }: { href?: string }) {
  return (
    <Link href={href} aria-label="Kickstand home" className="logo">
      <Mark />
      Kickstand
    </Link>
  );
}
