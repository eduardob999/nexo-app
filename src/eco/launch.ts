/**
 * Home-screen shortcuts (manifest `shortcuts`) open the app with a query flag. `?add=1` is "New card": it opens the
 * Add sheet once, and the flag is removed from the address so a reload does not open it again.
 * `?add=voice` is "Voice note": it starts recording instead.
 * Returns whether the flag was there and the address to replace the current one with.
 */
export function takeAddFlag(loc: { pathname: string; search: string; hash: string }): { add: boolean; voice?: true; url: string } {
  const q = new URLSearchParams(loc.search);
  const want = q.get('add');
  if (want !== '1' && want !== 'voice') return { add: false, url: loc.pathname + loc.search + loc.hash };
  q.delete('add');
  const rest = q.toString();
  const url = loc.pathname + (rest ? `?${rest}` : '') + loc.hash;
  return want === 'voice' ? { add: false, voice: true, url } : { add: true, url };
}
