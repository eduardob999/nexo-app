/**
 * Home-screen shortcuts (manifest `shortcuts`) open the app with a query flag. `?add=1` is "New card": it opens the
 * Add sheet once, and the flag is removed from the address so a reload does not open it again.
 * Returns whether the flag was there and the address to replace the current one with.
 */
export function takeAddFlag(loc: { pathname: string; search: string; hash: string }): { add: boolean; url: string } {
  const q = new URLSearchParams(loc.search);
  if (q.get('add') !== '1') return { add: false, url: loc.pathname + loc.search + loc.hash };
  q.delete('add');
  const rest = q.toString();
  return { add: true, url: loc.pathname + (rest ? `?${rest}` : '') + loc.hash };
}
