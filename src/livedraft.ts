import type { Draft } from './types';

/**
 * The drafts a card's thread shows in full, newest change first. His words, 2026-12-21 (nmxwrxndo7mg): "include the
 * current version of the drafts in the inline chat to see changes in real time". He had asked for four cuts to the
 * 京都ライフ notice in a row and each time had to leave the card for the Drafts tab to see what the text now said.
 * Only drafts still to go out: a sent or discarded one is history and keeps its plain link.
 */
export function liveDrafts(drafts: Draft[], cardId: string): Draft[] {
  return drafts
    .filter((d) => d.linkedNote === cardId && (d.status === 'drafted' || d.status === 'needs-info'))
    .sort((a, b) => draftChangedAt(b).localeCompare(draftChangedAt(a)));
}

/** When the text last changed: his own edit or Nexo's revision, whichever is later, else when it was made. A date that cannot be read counts for nothing. */
export function draftChangedAt(d: Draft): string {
  const at = [d.editedAt, d.revisedAt, d.ts].map((x) => Date.parse(x ?? '')).filter((n) => !Number.isNaN(n));
  return at.length ? new Date(Math.max(...at)).toISOString() : '';
}
