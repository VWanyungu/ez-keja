import type { PassFeature } from '@/types/pass';

/** Only same-site paths are followed back to; anything else (other hosts, `//x`) falls back. */
export function safeReturnTo(value: string | null | undefined, fallback = '/'): string {
  return value && value.startsWith('/') && !value.startsWith('//') && !value.startsWith('/\\') ? value : fallback;
}

export function passPath(returnTo?: string, feature?: PassFeature): string {
  const params = new URLSearchParams();
  if (returnTo) params.set('returnTo', returnTo);
  if (feature) params.set('feature', feature);
  const query = params.toString();
  return query ? `/pass?${query}` : '/pass';
}

/** `/login` with where to go afterwards. The login page does not read `returnTo` yet (F5 wires it). */
export function loginPath(returnTo: string): string {
  return `/login?${new URLSearchParams({ returnTo })}`;
}
