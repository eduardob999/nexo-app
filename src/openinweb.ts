/** A link tapped in Nexo opens in the Web tab, the browser on the PC, so Nexo can read and fill the page with him
 *  (card nmxzhtx3dqge, 2026-12-23). Links that open a phone app, or that the PC cannot use for him, stay on the phone. */
const PHONE = /(^|\.)(zoom\.us|meet\.google\.com|teams\.microsoft\.com|maps\.app\.goo\.gl|maps\.google\.com|drive\.google\.com|docs\.google\.com|claude\.ai|line\.me)$/i;

export function opensInWeb(href: string): boolean {
  try {
    const u = new URL(href);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    if (PHONE.test(u.hostname)) return false;
    if (/(^|\.)google\.[a-z.]+$/i.test(u.hostname) && u.pathname.startsWith('/maps')) return false;
    return !(u.hostname.endsWith('github.io') && u.pathname.startsWith('/nexo-app'));
  } catch { return false; }
}

/** Nexo's own link to the Web tab. It is drawn as a button and opens the tab in place (card nmxzhtx3dqge). */
export function isWebTab(href: string): boolean {
  try { const u = new URL(href); return u.hostname.endsWith('github.io') && u.pathname.startsWith('/nexo-app') && u.hash === '#/web'; } catch { return false; }
}

let pending: string | null = null;
export const openInWeb = (url: string): void => { pending = url; window.location.hash = '#/web'; };
export const takePending = (): string | null => { const u = pending; pending = null; return u; };
