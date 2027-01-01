import { INSTALL_PAGE } from './phoneweb';

/** The Android app (android/): the same Nexo, plus widgets, alarms and the phone's own notifications. */
export const ANDROID_LATEST = 8;
/** Its settings screen on the phone. Without the app, its install page opens. */
export const ANDROID_SETUP = `intent://setup#Intent;scheme=nexo;package=io.github.eduardob999.nexo;S.browser_fallback_url=${encodeURIComponent(INSTALL_PAGE)};end`;
/** "Update now": the app (1.8 on) downloads and installs the latest release. An older app, or none, gets the install page. */
export const ANDROID_UPDATE = ANDROID_SETUP.replace('intent://setup#', 'intent://update#');
const KEY = 'nexo-android-code';

/** The app opens Nexo with `?app=<its version>`. Returns that version and the address without it. */
export function takeAppFlag(loc: { pathname: string; search: string; hash: string }): { code: number | null; url: string } {
  const q = new URLSearchParams(loc.search);
  const v = q.get('app');
  if (v === null) return { code: null, url: loc.pathname + loc.search + loc.hash };
  q.delete('app');
  const rest = q.toString();
  return { code: /^\d{1,6}$/.test(v) ? Number(v) : null, url: loc.pathname + (rest ? `?${rest}` : '') + loc.hash };
}

/** Call once at start-up, before anything reads the address. */
export function noteAndroidApp(): void {
  if (!window.location.search.includes('app=')) return;
  const { code, url } = takeAppFlag(window.location);
  try { if (code) localStorage.setItem(KEY, String(code)); } catch { /* ignore */ }
  window.history.replaceState(window.history.state, '', url);
}

export type AndroidState = 'none' | 'get' | 'update' | 'current';

/** What to offer: nothing off Android, the download, an update, or nothing more. */
export function androidState(agent: string, code: number, latest = ANDROID_LATEST): AndroidState {
  if (!/Android/i.test(agent)) return 'none';
  return !code ? 'get' : code < latest ? 'update' : 'current';
}
/** The version of the installed app, as it said when it last opened Nexo. 0 when it never did. */
export function androidCode(): number {
  try { return Number(localStorage.getItem(KEY)) || 0; } catch { return 0; }
}
export function useAndroidState(): AndroidState {
  return androidState(navigator.userAgent, androidCode());
}
