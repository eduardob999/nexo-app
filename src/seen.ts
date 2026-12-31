import type { Card } from './types';

const KEY = 'nexo-seen';

export interface Store { baseline: string; seen: Record<string, string> }

export function seenStore(): Store {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as Store;
  } catch { /* storage blocked: every card then counts as seen from now */ }
  return { baseline: new Date().toISOString(), seen: {} };
}

function save(s: Store): void {
  try { window.localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* nothing to do */ }
}

/**
 * A card is new when Nexo's newest entry on it is later than the moment he last opened it. The first time
 * the app runs on a device, everything already there counts as read (the baseline), so the first screen is not
 * a wall of markers. The times also go to his other devices (seensync.ts); the baseline stays here.
 */
export function isNew(card: Card, store: Store): boolean {
  if (card.last?.by !== 'nexo') return false;
  const t = Date.parse(card.last.ts);
  if (Number.isNaN(t)) return false;
  const since = Math.max(Date.parse(store.baseline) || 0, Date.parse(store.seen[card.id] ?? '') || 0);
  return t > since;
}

export function isNewCard(card: Card): boolean {
  return isNew(card, seenStore());
}

/** When he last opened or dismissed each card on this device. */
export const seenTimes = (): Record<string, string> => seenStore().seen;

/** Fired when a card was opened or dismissed, for a list that stays on screen beside it. */
export const SEEN_EVENT = 'nexo:seen';

export function markSeen(cardId: string): void {
  const s = seenStore();
  s.seen[cardId] = new Date().toISOString();
  save(s);
  window.dispatchEvent(new Event(SEEN_EVENT));
}

/** The times two devices know, the later one for each card; the same object when `b` adds nothing. Pure. */
export function laterOf(a: Record<string, string>, b: Readonly<Record<string, string>>): Record<string, string> {
  const add = Object.entries(b).filter(([id, t]) => (Date.parse(t) || 0) > (Date.parse(a[id] ?? '') || 0));
  return add.length ? { ...a, ...Object.fromEntries(add) } : a;
}

/** Takes in what he opened on another device. */
export function mergeSeen(theirs: Readonly<Record<string, string>>): void {
  const s = seenStore();
  const seen = laterOf(s.seen, theirs);
  if (seen === s.seen) return;
  save({ ...s, seen });
  window.dispatchEvent(new CustomEvent(SEEN_EVENT, { detail: 'remote' }));
}

/** Make sure a baseline exists, so a first run does not mark the whole board new. */
export function ensureBaseline(): void {
  try {
    if (!window.localStorage.getItem(KEY)) save({ baseline: new Date().toISOString(), seen: {} });
  } catch { /* storage blocked */ }
}
