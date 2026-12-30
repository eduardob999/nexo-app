import type { Card, Entry } from './types';

/** The message an open card shows under its title. None when the only message is the title he typed himself. */
export function latestEntry(card: Card, entries: readonly Entry[]): Entry | null {
  const last = entries[entries.length - 1];
  if (!last || !last.text.trim()) return null;
  return entries.length === 1 && last.text.trim() === (card.title ?? '').trim() ? null : last;
}

/** Up to this many messages are all shown. */
const ALL = 6;
const KEEP = 3;

const plain = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * How many of the oldest messages a long card folds. Never the message with the question still open, nor any message of
 * his after Nexo's last answer, which is where one he has just sent always is.
 */
export function foldCount(card: Card, entries: readonly Entry[]): number {
  if (entries.length <= ALL) return 0;
  let from = entries.length - KEEP;
  while (from > 0 && entries.slice(from).every((e) => e.by === 'eduardo') && entries[from - 1]?.by === 'eduardo') from--;
  if (card.ask && card.status !== 'done') {
    const ask = plain(card.ask);
    let at = -1;
    entries.forEach((e, i) => { if (e.by !== 'eduardo' && plain(e.text).includes(ask)) at = i; });
    // Asked in other words than the message: it was asked in Nexo's last one.
    if (at < 0) entries.forEach((e, i) => { if (e.by !== 'eduardo') at = i; });
    if (at >= 0) from = Math.min(from, at);
  }
  return from < 2 ? 0 : from;
}
