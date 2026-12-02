/** "Grace Wanjiru" becomes "Grace W."; a single name stays as it is. */
export function shortName(displayName: string) {
  const [first = '', ...rest] = displayName.trim().split(/\s+/);
  const last = rest.at(-1);
  return last ? `${first} ${last.charAt(0).toUpperCase()}.` : first;
}
