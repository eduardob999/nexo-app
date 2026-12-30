import type { Card, Resource } from './types';

export const KIND_LABEL: Record<string, string> = { deck: 'Decks', paper: 'Papers', repo: 'Repos', doc: 'Docs', link: 'Links', file: 'Files', video: 'Video' };
export const KIND_ORDER = ['deck', 'paper', 'repo', 'doc', 'link', 'file', 'video'];

/** Resources grouped by kind in a fixed order, newest first inside each. Archived ones are left out. */
export function groupResources(items: Resource[]): { kind: string; label: string; items: Resource[] }[] {
  const live = items.filter((r) => !r.archived);
  const kinds = [...KIND_ORDER, ...live.map((r) => r.kind).filter((k) => !KIND_ORDER.includes(k))];
  return [...new Set(kinds)]
    .map((k) => ({ kind: k, label: KIND_LABEL[k] ?? k, items: live.filter((r) => r.kind === k).sort((a, b) => String(b.ts ?? '').localeCompare(String(a.ts ?? ''))) }))
    .filter((g) => g.items.length > 0);
}

/** Only https and http addresses become links; anything else (a path, javascript:) is shown as text to copy. */
export function isWebLink(target: string): boolean {
  return /^https?:\/\/[^\s"'<>]+$/i.test(target.trim());
}

/**
 * The start of the day `days` days before `now`, as ISO text: where a query over the last days begins. To the day and not
 * the millisecond, because Firestore charges only for changes when the same question is asked again within half an hour,
 * and a new number makes it a new question that is read in full.
 */
export function doneCutoff(now: Date, days = 30): string {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - days).toISOString();
}

/**
 * The start of today as `doneAt` text, in UTC. A time written with Japan's offset sorts up to nine hours later than it is,
 * so the query can also bring in some from last night, and never leaves out one from today. dayCount drops the extra.
 */
export function dayStart(now: Date): string {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
}

/** A window query on doneAt can still return a card that was reopened in the meantime; only finished cards belong on the Shelf. */
export function onlyDone(cards: Card[]): Card[] {
  return cards.filter((c) => c.status === 'done');
}

/** Finished cards, most recently finished first. */
export function recentDone(cards: Card[]): Card[] {
  const t = (c: Card) => Date.parse((c as Card & { doneAt?: string }).doneAt ?? c.due ?? '') || 0;
  return [...cards].sort((a, b) => t(b) - t(a));
}

/** Whether every word he typed is somewhere in these texts, in any order. */
export function fits(query: string, ...texts: (string | undefined)[]): boolean {
  const all = texts.join(' ').toLowerCase();
  return query.toLowerCase().split(/\s+/).every((w) => all.includes(w));
}

/** Finished cards under the day they were finished, in the order given. A card with no time comes under "Earlier". */
export function doneByDay(cards: Card[], now: Date): { day: string; cards: Card[] }[] {
  const key = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const out: { day: string; cards: Card[] }[] = [];
  for (const c of cards) {
    const d = new Date(c.doneAt ?? '');
    const day = Number.isNaN(d.getTime()) ? 'Earlier' : key(d) === key(now) ? 'Today' : key(d) === key(yesterday) ? 'Yesterday'
      : d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) });
    const same = out.find((g) => g.day === day);
    if (same) same.cards.push(c); else out.push({ day, cards: [c] });
  }
  return out;
}

/** The last part of a path or the site of a link: what a row shows of where it leads. */
export function shortTarget(target: string): string {
  const t = target.trim();
  if (!isWebLink(t)) return t.split(/[\\/]/).filter(Boolean).pop() ?? t;
  return t.replace(/^https?:\/\/(www\.)?/i, '').split(/[/?#]/)[0] ?? t;
}
