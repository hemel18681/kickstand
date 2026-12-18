/**
 * Where to go after signing in. Only paths inside this app are allowed, so a link like
 * /sign-in?next=https://evil.example can't send someone off-site.
 */
export function safeNext(next: string | null | undefined, fallback = '/app'): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return fallback;
  if (next.startsWith('/sign-in') || next.startsWith('/sign-up')) return fallback;
  return next;
}
