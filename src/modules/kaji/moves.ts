/**
 * Chores moved or taken off by hand on this phone, kept until the server's plan has them. With no signal the move itself waits, not
 * a copy of the week, so what the other person moved meanwhile stays.
 */
import type { PlannedItem } from './model';

export interface Move { id: string; to?: { uid: string; start: number; end: number } }

export function applyMoves(items: PlannedItem[], moves: readonly Move[]): PlannedItem[] {
  return moves.reduce((all, m) => (m.to ? all.map((x) => (x.id === m.id ? { ...x, ...m.to, pinned: true } : x)) : all.filter((x) => x.id !== m.id)), items);
}

/** A later move of the same chore takes the place of the earlier one. */
export const addMoves = (old: readonly Move[], more: readonly Move[]): Move[] => [...old.filter((m) => !more.some((n) => n.id === m.id)), ...more];

/** The moves that turn one list into the other. */
export const movesBetween = (from: PlannedItem[], to: PlannedItem[]): Move[] => to.flatMap((x) => {
  const was = from.find((y) => y.id === x.id);
  return was && (was.uid !== x.uid || was.start !== x.start || was.end !== x.end) ? [{ id: x.id, to: { uid: x.uid, start: x.start, end: x.end } }] : [];
});

const key = (hid: string) => `nexo-kaji-moves:${hid}`;
const isMove = (m: unknown): m is Move => !!m && typeof m === 'object' && typeof (m as Move).id === 'string';
/** A move whose time has passed is dropped. */
export function loadMoves(hid: string, now: number): Move[] {
  try { return (JSON.parse(localStorage.getItem(key(hid)) ?? '[]') as unknown[]).filter(isMove).filter((m) => !m.to || m.to.end > now); } catch { return []; }
}
export function storeMoves(hid: string, moves: readonly Move[]): void {
  try { if (moves.length) localStorage.setItem(key(hid), JSON.stringify(moves)); else localStorage.removeItem(key(hid)); } catch { /* storage blocked */ }
}
