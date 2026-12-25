import { when } from './agenda';
import { windowEnd } from './urgency';
import type { Card, PlanSide, TrainOption } from './types';

/**
 * Another card that has him at a station of the trip on the same day, such as buying a ticket on the way home. Each journey
 * is read for whether it stops there and how long it leaves, so a cheaper or later one that skips the errand says so.
 */
export interface Errand { card: Card; at: number; station: string; need: number }

/** Counted for an errand that has no end time of its own. */
export const ERRAND_MIN = 10;

const mins = (s: string | undefined): number | null => { const m = /^(\d{1,2}):(\d{2})$/.exec(s ?? ''); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
export const clock = (m: number): string => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
/** "三条(京都府)" and "三条駅" are the same station. */
const bare = (s: string | undefined): string => (s ?? '').replace(/[(（].*?[)）]/g, '').replace(/(駅| station)$/i, '').trim();
const rides = (o: TrainOption) => (o.steps ?? []).filter((s) => s.kind === 'train');

/** Only a place that names the station itself counts: an address on a street of the same name is somewhere else. */
const placeIs = (card: Card, station: string): boolean => bare((card.place ?? '').split(/[,、]/)[0]) === station;

export function errandOf(side: PlanSide | null | undefined, due: string | null | undefined, tripId: string | undefined, cards: Card[]): Errand | undefined {
  const day = when(due)?.day;
  const options = (side?.options ?? []).filter((o) => rides(o).length);
  if (!day || !options.length) return undefined;
  const stations = new Set(options.flatMap((o) => rides(o).flatMap((s) => [bare(s.from), bare(s.to)])).filter(Boolean));
  const from = Math.min(...options.map((o) => mins(o.start ?? o.leave) ?? Infinity)) - 60;
  const to = Math.max(...options.map((o) => mins(o.arrive) ?? -Infinity));
  return cards.flatMap((card): Errand[] => {
    const w = when(card.due);
    if (card.id === tripId || card.status === 'done' || card.deleted || /^(TRIP|INFO|HOLIDAY|ASSIGNMENT)$/i.test(card.type ?? '')) return [];
    if (!w || w.day !== day || w.min === null || w.min < from || w.min > to) return [];
    const station = [...stations].find((s) => placeIs(card, s));
    if (!station) return [];
    const end = mins(windowEnd(card.dueEnd));
    return [{ card, at: w.min, station, need: end !== null && end > w.min ? end - w.min : ERRAND_MIN }];
  }).sort((a, b) => a.at - b.at)[0];
}

/** Minutes a journey leaves at the errand's station from its hour on. Null when it does not stop there; no limit when it ends there. */
export function roomFor(o: TrainOption, e: Errand): number | null {
  const list = rides(o);
  const i = list.findIndex((s) => bare(s.from) === e.station);
  if (i < 0) return bare(list[list.length - 1]?.to) === e.station ? Infinity : null;
  const board = mins(list[i]?.board);
  if (board === null) return null;
  // At the first station he can be early; at a change he is there only from the train before.
  return board - Math.max(e.at, (i > 0 ? mins(list[i - 1]?.alight) : null) ?? e.at);
}

/** What a journey does to the errand, in a few words. Empty when there is time for it. */
export function errandNote(o: TrainOption, e: Errand): string {
  const room = roomFor(o, e);
  if (room === null) return `Skips ${e.station}`;
  if (room >= e.need) return '';
  return room > 0 ? `Only ${room} min at ${e.station}` : `Too early for ${clock(e.at)}`;
}

/** The first journey that leaves time for it, with the train to catch there and when to set off to be there at its hour. */
export function errandFit(side: PlanSide, e: Errand): { option: TrainOption; board: string; leave?: string } | undefined {
  const fits = (side.options ?? []).filter((o) => { const r = roomFor(o, e); return r !== null && r >= e.need && r !== Infinity; })
    .map((option) => ({ option, list: rides(option) }))
    .map(({ option, list }) => ({ option, i: list.findIndex((s) => bare(s.from) === e.station), board: list.find((s) => bare(s.from) === e.station)?.board ?? '' }))
    .sort((a, b) => a.board.localeCompare(b.board) || a.option.arrive.localeCompare(b.option.arrive));
  const f = fits[0];
  if (!f) return undefined;
  const start = mins(f.option.start ?? f.option.leave), board = mins(f.board);
  const way = f.i === 0 && start !== null && board !== null ? board - start : null;
  return { option: f.option, board: f.board, ...(way !== null && way > 0 ? { leave: clock(e.at - way) } : {}) };
}
