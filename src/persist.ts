import { useState } from 'react';

/** What storage would not take (blocked, or full): kept for as long as the app is open, so leaving a screen does not lose it. */
const unsaved = new Map<string, string>();

/** Write a draft, or forget it when it is empty. Storage may be blocked, which is not an error here. */
export function storeDraft(key: string, v: string): void {
  const full = `nexo-draft-${key}`;
  unsaved.delete(full);
  try { if (v) window.localStorage.setItem(full, v); else window.localStorage.removeItem(full); } catch { if (v) unsaved.set(full, v); }
}

/** What is kept for a box right now, whichever screen wrote it last. `shown` is the answer when storage is blocked. */
export function storedDraft(key: string, shown: string): string {
  const full = `nexo-draft-${key}`;
  try { return unsaved.get(full) ?? window.localStorage.getItem(full) ?? ''; } catch { return shown; }
}

/** A text box that survives a reload, a re-render and a tab being discarded, until it is sent. Per device only. */
export function usePersisted(key: string): [string, (v: string) => void] {
  const [value, set] = useState(() => storedDraft(key, ''));
  const update = (v: string) => {
    set(v);
    storeDraft(key, v);
  };
  return [value, update];
}
