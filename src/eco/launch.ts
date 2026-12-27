/**
 * Home-screen shortcuts (manifest `shortcuts`) open the app with a query flag. `?add=1` is "New card": it opens the
 * Add sheet once, and the flag is removed from the address so a reload does not open it again.
 * `?add=voice` is "Voice note": it starts recording instead.
 * The Android side button adds `#say=<what was said>` to `?add=1`, so the words are already in the sheet. It is in the
 * fragment, which no server is sent.
 * Returns whether the flag was there and the address to replace the current one with.
 */
export function takeAddFlag(loc: { pathname: string; search: string; hash: string }): { add: boolean; voice?: true; say?: string; url: string } {
  const q = new URLSearchParams(loc.search);
  const want = q.get('add');
  if (want !== '1' && want !== 'voice') return { add: false, url: loc.pathname + loc.search + loc.hash };
  q.delete('add');
  const rest = q.toString();
  const said = loc.hash.startsWith('#say=') ? loc.hash.slice(5) : undefined;
  const url = loc.pathname + (rest ? `?${rest}` : '') + (said === undefined ? loc.hash : '');
  if (want === 'voice') return { add: false, voice: true, url };
  let say = '';
  try { say = decodeURIComponent(said ?? '').trim().slice(0, 2000); } catch { /* a broken address carries nothing */ }
  return { add: true, ...(say ? { say } : {}), url };
}
