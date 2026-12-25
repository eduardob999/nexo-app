import type { Card } from './types';

export function isTrip(card: Card): boolean {
  return card.trip === true || card.type === 'TRIP';
}

const DAY = 86_400_000;

/** Two lists of cards merged by id, the second winning, so two queries can feed one screen. */
export function mergeById(a: Card[], b: Card[]): Card[] {
  const m = new Map<string, Card>();
  for (const c of a) m.set(c.id, c);
  for (const c of b) m.set(c.id, c);
  return [...m.values()];
}

/** Finished trips, most recent first, for the Past fold. */
export function pastTrips(done: Card[]): Card[] {
  const t = (c: Card) => Date.parse(c.due ? (c.due.length <= 10 ? `${c.due}T12:00:00` : c.due) : '') || 0;
  return done.filter((c) => isTrip(c) && !c.deleted).sort((a, b) => t(b) - t(a));
}

/**
 * Open trips by how close they are. The old board folded a trip until it was imminent so the list stays
 * clean; the same line: soon is up to three days out, everything after that is Later. A trip with no date
 * stays in Soon, since a fold is where a thing goes to be missed.
 */
export function tripGroups(cards: Card[], now: Date): { soon: Card[]; later: Card[] } {
  const t = (c: Card) => (c.due ? new Date(c.due.length <= 10 ? `${c.due}T23:59:59` : c.due).getTime() : Number.NaN);
  const open = cards.filter((c) => isTrip(c) && c.status !== 'done').sort((a, b) => (t(a) || Infinity) - (t(b) || Infinity));
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const later = (c: Card) => !Number.isNaN(t(c)) && t(c) >= start + 4 * DAY;
  return { soon: open.filter((c) => !later(c)), later: open.filter(later) };
}

/**
 * The trip shown in the alarm at the very top of Today. His words on nmxnv0db5ok0: "The current trip card should go to
 * the very top as if it was an alarm", and on trip-class-1222: "I don't want the cards to disappear until the trip has
 * been confirmed finished." So time never removes it: an open trip stays from its day on until it is marked done. With
 * several, the one that has started last (from an hour before leaving) wins; before any starts, today's earliest.
 */
export function currentTrip(cards: Card[], now: Date): Card | undefined {
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const open = cards.filter((c) => isTrip(c) && c.status !== 'done' && !c.deleted && !!c.due && c.due.slice(0, 10) <= today).map((c) => {
    const due = c.due ?? '';
    const start = due.length > 10 ? Date.parse(due) : Date.parse(`${due}T00:00:00`);
    return { c, start };
  }).sort((a, b) => a.start - b.start);
  const started = open.filter((x) => x.start <= now.getTime() + 3_600_000);
  return (started.length ? started[started.length - 1] : open[0])?.c;
}

/**
 * `bring` in the shape the screens read. A tick has written plain strings, which drew as empty lines (nmxnv2vs3om8).
 * Nothing is dropped, so an index still names the same item in state.json when he ticks one.
 */
export function bringList(card: Card): { t: string; got?: boolean }[] {
  const raw = (card.bring ?? []) as unknown[];
  return raw.map((b): { t: string; got?: boolean } => {
    if (typeof b === 'string') return { t: b, got: false };
    if (b && typeof b === 'object') {
      const o = b as { t?: unknown; text?: unknown; got?: boolean };
      return { got: !!o.got, t: String(o.t ?? o.text ?? '') };
    }
    return { t: String(b ?? ''), got: false };
  });
}

/** What never leaves the bag is not worth a line, nor a tick, on a list of things to bring. */
const IN_THE_BAG = /^\s*(phone|water|umbrella|wallet)\s*$/i;

/** The lines of a "Bring" list to show, each with its place in the stored list, which is how a tick names it. */
export function carried<T extends { t: string }>(bring: readonly T[]): (T & { at: number })[] {
  return bring.map((b, at) => ({ ...b, at })).filter((b) => !IN_THE_BAG.test(b.t));
}
