import { useEffect, useState } from 'react';
import { canAnimate, navigate, screenKey, startAt, willMove } from './nav';

export type Route =
  | { name: 'today' }
  | { name: 'nexo' }
  | { name: 'drafts'; id?: string }
  | { name: 'upcoming' }
  | { name: 'browse' }
  | { name: 'settings' }
  | { name: 'search' }
  | { name: 'shelf'; id?: string }
  | { name: 'new' }
  | { name: 'plans'; id?: string; card?: string }
  | { name: 'notes'; id?: string }
  | { name: 'chat' }
  | { name: 'web' }
  | { name: 'sleep' }
  | { name: 'study' }
  | { name: 'practice' }
  | { name: 'course'; id?: string }
  | { name: 'homework'; id?: string }
  | { name: 'kaji'; id?: string }
  | { name: 'card'; id: string };

/** A broken escape in an old or cut-off link is taken as it stands; decodeURIComponent throws, which took the whole app down. */
export function unescaped(s: string): string {
  try { return decodeURIComponent(s); } catch { return s; }
}

export function parseHash(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (parts[0] === 'card' && parts[1]) return { name: 'card', id: unescaped(parts[1]) };
  if (parts[0] === 'nexo') return { name: 'nexo' };
  if (parts[0] === 'drafts') return parts[1] ? { name: 'drafts', id: unescaped(parts[1]) } : { name: 'drafts' };
  if (parts[0] === 'upcoming') return { name: 'upcoming' };
  // The settings were the lower half of Browse; the old addresses of its parts open them.
  if (parts[0] === 'settings' || (parts[0] === 'browse' && parts[1] && parts[1] !== 'usage')) return { name: 'settings' };
  if (parts[0] === 'browse') return { name: 'browse' };
  if (parts[0] === 'search') return { name: 'search' };
  if (parts[0] === 'shelf') return parts[1] ? { name: 'shelf', id: unescaped(parts[1]) } : { name: 'shelf' };
  if (parts[0] === 'new') return { name: 'new' };
  // The Trips screen is gone (nobody opened it); an old link shows the days ahead, trips included.
  if (parts[0] === 'trips') return { name: 'upcoming' };
  if (parts[0] === 'plans') return parts[1] ? { name: 'plans', id: unescaped(parts[1]), ...(parts[2] ? { card: unescaped(parts[2]) } : {}) } : { name: 'plans' };
  if (parts[0] === 'notes') return parts[1] ? { name: 'notes', id: unescaped(parts[1]) } : { name: 'notes' };
  // Money moved into Kaji; the old address still opens it.
  if (parts[0] === 'money') return { name: 'kaji', id: 'money' };
  if (parts[0] === 'chat') return { name: 'chat' };
  if (parts[0] === 'web') return { name: 'web' };
  if (parts[0] === 'sleep') return { name: 'sleep' };
  if (parts[0] === 'study') return { name: 'study' };
  if (parts[0] === 'practice') return { name: 'practice' };
  if (parts[0] === 'course') return parts[1] ? { name: 'course', id: unescaped(parts[1]) } : { name: 'course' };
  if (parts[0] === 'homework') return parts[1] ? { name: 'homework', id: unescaped(parts[1]) } : { name: 'homework' };
  if (parts[0] === 'kaji') return parts[1] ? { name: 'kaji', id: unescaped(parts[1]) } : { name: 'kaji' };
  return { name: 'today' };
}

/** True when the address asks for Kaji's money tab. */
export function wantsMoney(hash = typeof window === 'undefined' ? '' : window.location.hash): boolean {
  return /^#\/(kaji\/)?money$/.test(hash);
}

/** The route lives in the URL hash, so the phone's back gesture and a reload both work with no router library. */
export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash));
  useEffect(() => {
    let key = screenKey(parseHash(window.location.hash));
    startAt(key);
    // The phone's own back gesture may have moved the screen already; then it is not moved twice. popstate comes first.
    let moved = false;
    const onPop = (e: PopStateEvent) => { moved = (e as PopStateEvent & { hasUAVisualTransition?: boolean }).hasUAVisualTransition === true; };
    const on = () => {
      const next = parseHash(window.location.hash);
      const already = moved;
      moved = false;
      const to = screenKey(next);
      if (to === key || next.name === 'search') { setRoute(next); return; }
      const dir = navigate(to, window.scrollY);
      key = to;
      // Tabs switch at once: he does it all day, and movement there only adds a wait.
      willMove(dir !== 'across' && !already && canAnimate() ? dir : null);
      setRoute(next);
    };
    window.addEventListener('popstate', onPop);
    window.addEventListener('hashchange', on);
    return () => { window.removeEventListener('popstate', onPop); window.removeEventListener('hashchange', on); };
  }, []);
  return route;
}
