import { carried, isTrip } from './trips';
import type { Card } from './types';
import { bandOf } from './urgency';

/**
 * "Seen", the short press on a card's ring (nmye3tqe7oxa): the card stays, dimmed, until something new is written on it.
 * An alarm, a thing about to start and an assignment never dim, and never close this way.
 */
export function isProtected(card: Card, now: Date): boolean {
  const band = bandOf(card, now);
  return band === 'alarm' || band === 'incoming' || band === 'assignment';
}

export function isQuiet(card: Card, now: Date): boolean {
  return !!card.quiet && card.status !== 'done' && card.quiet.last === (card.last?.ts ?? '') && !isProtected(card, now);
}

/** What a short press does. `open` is the open cards, to leave alone one that is tied to another: closing it would close that one too. */
export function seenAction(card: Card, open: readonly Card[], pendingDrafts: number, now: Date): 'close' | 'quiet' | 'read' {
  if (isProtected(card, now)) return 'read';
  const tag = (card.type ?? '').toUpperCase();
  const owes = !!card.ask || card.last?.by === 'eduardo' || pendingDrafts > 0 || !!card.ready || isTrip(card)
    || (card.items ?? []).some((i) => !i.done && !i.deleted) || carried(card.bring ?? []).some((b) => !b.got);
  const tied = !!card.linkedNote || (card.links?.length ?? 0) > 0 || open.some((c) => c.linkedNote === card.id || (c.links ?? []).includes(card.id));
  return (tag === 'INFO' || tag === 'ANSWER') && !owes && !tied ? 'close' : 'quiet';
}
