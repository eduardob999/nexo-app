/** Keyboard at a computer. Pure: which key means what, and which card is next. */
export type DeskKey = 'next' | 'prev' | 'done' | 'reply' | 'new' | 'later' | 'close' | 'help' | { go: string };

const GO: Record<string, string> = { 1: '#/', 2: '#/upcoming', 3: '#/kaji', 4: '#/drafts', 5: '#/web', 6: '#/browse', 7: '#/chat' };
export const KEYS: { keys: string[]; does: string }[] = [
  { keys: ['J', 'K'], does: 'Next, previous card, draft or note' },
  { keys: ['E'], does: 'Mark the open card done' },
  { keys: ['R'], does: 'Reply in the open card' },
  { keys: ['L'], does: 'Move the open card to another day' },
  { keys: ['Esc'], does: 'Leave the text box, then close the card' },
  { keys: ['C'], does: 'New card' },
  { keys: ['/'], does: 'Search everything' },
  { keys: ['1', '7'], does: 'Go to Today, Upcoming, Kaji, Drafts, Web, Browse, Live chat' },
  { keys: ['?'], does: 'This list' },
];

/** `typing`: the key goes into a text box, where only Esc means something here. */
export function deskKey(e: { key: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; repeat?: boolean; isComposing?: boolean }, typing: boolean): DeskKey | null {
  if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return null;
  if (e.key === 'Escape') return 'close';
  if (typing) return null;
  const k = e.key.toLowerCase();
  if (k === 'j' || k === 'arrowdown') return 'next';
  if (k === 'k' || k === 'arrowup') return 'prev';
  if (e.repeat) return null;                      // a key held down closes one card, not ten
  if (k === '?') return 'help';
  if (k in GO) return { go: GO[k] as string };
  return k === 'e' ? 'done' : k === 'r' ? 'reply' : k === 'c' ? 'new' : k === 'l' ? 'later' : null;
}

/** The card after or before the open one. With none open, or one that has left the list, the first (or the last). */
export function neighbour(ids: readonly string[], open: string | null, by: 1 | -1): string | null {
  if (ids.length === 0) return null;
  const at = open === null ? -1 : ids.indexOf(open);
  if (at < 0) return (by === 1 ? ids[0] : ids[ids.length - 1]) as string;
  return ids[Math.min(ids.length - 1, Math.max(0, at + by))] as string;
}

/** What to open once `id` is done: the one below it, or above when it was the last. */
export function afterDone(ids: readonly string[], id: string): string | null {
  const at = ids.indexOf(id);
  return at < 0 ? null : ids[at + 1] ?? ids[at - 1] ?? null;
}
