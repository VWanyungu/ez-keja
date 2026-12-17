import type { PassFeature } from '@/types/pass';

/**
 * Only same-site paths are followed back to: one `/`, then no second `/` or backslash (`//host`, `/\\host`) and no
 * control characters (a tab or newline is stripped by URL parsers, which turns `/\t/host` into `//host`). Else `fallback`.
 */
export function safeReturnTo(value: string | null | undefined, fallback = '/'): string {
  if (!value || !value.startsWith('/') || value.startsWith('//')) return fallback;
  for (const ch of value) {
    const code = ch.charCodeAt(0);
    if (ch === '\\' || code < 0x20 || code === 0x7f) return fallback;
  }
  return value;
}

export function passPath(returnTo?: string, feature?: PassFeature): string {
  const params = new URLSearchParams();
  if (returnTo) params.set('returnTo', returnTo);
  if (feature) params.set('feature', feature);
  const query = params.toString();
  return query ? `/pass?${query}` : '/pass';
}

/** `/login` with where to go afterwards; `GuestRoute` sends a signed-in visitor there (the login and register pages keep the query between them). */
export function loginPath(returnTo: string): string {
  return `/login?${new URLSearchParams({ returnTo })}`;
}

/** Where a visitor who is now signed in goes: the safe `returnTo`, never back to a guest-only page (that would loop). */
export function afterLoginPath(returnTo: string | null): string {
  const target = safeReturnTo(returnTo);
  return /^\/(login|register|accept-invite)(\/|\?|$)/.test(target) ? '/' : target;
}
