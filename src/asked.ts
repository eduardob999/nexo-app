import type { Card } from './types';

/** When he last wrote on a card, by card, number of entries and last message, so a card is asked about once. '' says he never did. */
export type AskedTimes = Map<string, string>;

const KEY = (uid: string) => `nexo-asked:${uid}`;
export const askedKey = (c: Card): string => `${c.id}:${c.entryCount ?? 0}:${c.last?.ts ?? ''}`;

/** What this phone found out before, so opening the app again does not ask for every card anew. */
export function loadAsked(uid: string): AskedTimes {
  try {
    const v = JSON.parse(window.localStorage.getItem(KEY(uid)) ?? '{}') as unknown;
    return new Map(Object.entries(v && typeof v === 'object' ? v : {}).filter((e): e is [string, string] => typeof e[1] === 'string'));
  } catch { return new Map(); }
}

/** Keeps only the cards the last answer named, so the list does not grow. */
export function saveAsked(uid: string, times: AskedTimes, cards: Card[]): void {
  for (const k of [...times.keys()]) if (!cards.some((c) => askedKey(c) === k)) times.delete(k);
  try { window.localStorage.setItem(KEY(uid), JSON.stringify(Object.fromEntries(times))); } catch { /* storage blocked: it is asked again next time */ }
}
