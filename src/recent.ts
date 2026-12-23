/** The last things he opened, for the search's first screen. On this device only and kept per account. */
export interface Recent { key: string; title: string; href: string }

const MAX = 12;
const KEY = (uid: string) => `nexo-recent:${uid}`;

/** The list with `r` moved to the front. Pure. */
export function pushRecent(list: readonly Recent[], r: Recent, max = MAX): Recent[] {
  return [r, ...list.filter((x) => x.key !== r.key)].slice(0, max);
}

export function recents(uid: string): Recent[] {
  try {
    const v: unknown = JSON.parse(window.localStorage.getItem(KEY(uid)) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is Recent => !!x && typeof x.key === 'string' && typeof x.title === 'string' && typeof x.href === 'string') : [];
  } catch { return []; }
}

export function noteRecent(uid: string, r: Recent): void {
  try { window.localStorage.setItem(KEY(uid), JSON.stringify(pushRecent(recents(uid), r))); } catch { /* storage blocked */ }
}
