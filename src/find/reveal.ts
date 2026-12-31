import { unescaped } from '../useHash';

/** The part of a screen an address asks for: `#/drafts/<id>` is one draft, `#/browse/<part>` one block of Browse, `#/settings/<part>` one of Settings, `#/shelf/<id>` one saved thing. */
export function revealId(hash: string): string | null {
  const m = /^#\/(drafts|browse|shelf|settings)\/([^/?]+)/.exec(hash);
  if (!m) return null;
  // Settings lived in Browse, where Display was called settings.
  if (m[1] === 'browse' && m[2] !== 'usage') return `settings-${m[2] === 'settings' ? 'display' : unescaped(m[2] as string)}`;
  return `${m[1] === 'drafts' ? 'draft' : m[1]}-${unescaped(m[2] as string)}`;
}

/** Scroll to it once it is on the page (the screen may still be loading), opening the fold it sits in, and mark it briefly. */
export function reveal(id: string, tries = 20): () => void {
  let timer: number | undefined;
  const look = (left: number) => {
    const el = document.getElementById(id);
    if (!el) { if (left > 0) timer = window.setTimeout(() => look(left - 1), 80); return; }
    for (let d = el.closest('details'); d; d = d.parentElement?.closest('details') ?? null) d.open = true;
    el.scrollIntoView({ block: 'start' });
    el.classList.add('revealed');
    timer = window.setTimeout(() => el.classList.remove('revealed'), 1600);
  };
  look(tries);
  return () => window.clearTimeout(timer);
}

/** Go to an address, also when it is the one already showing: a screen inside Kaji may have moved on since. */
export function goTo(href: string): void {
  if (!href.startsWith('#')) { window.location.assign(href); return; }
  if (window.location.hash === href) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else window.location.hash = href;
}
