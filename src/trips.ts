import type { Card } from './types';

export function isTrip(card: Card): boolean {
  return card.trip === true || card.type === 'TRIP';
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
