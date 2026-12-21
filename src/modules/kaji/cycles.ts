/**
 * Balance cycles, replacing the rolling 28-day window (owner's spec, 2026-12-21). A week (Monday to Sunday, JST) starts every score and
 * target from zero, and half of any gap between the two people carries into the next week, so a steady weekly gap g settles at 2g.
 * A season is 13 weeks. At its end the raw total is shown and the balance, carry included, starts again from zero. Nothing is deleted:
 * the log is never touched, a cycle is only a way of reading it.
 */
import { DAY, dayStart, JST, MIN } from './time';

export const WEEK = 7 * DAY;
export const SEASON_WEEKS = 13;
/** Share of a week's gap that carries into the next week. */
export const CARRY = 0.5;
/** Season 1 starts Monday 2027-02-01 00:00 JST. Earlier seasons are 13-week blocks anchored back from it, so the code works today. */
export const SEASON1_START = Date.UTC(2027, 1, 1) - JST * MIN;

/** Midnight JST of the Monday of the week containing `ms`. */
export function weekStart(ms: number, tz = JST): number {
  const d = dayStart(ms, tz);
  const dow = (new Date(d + tz * MIN).getUTCDay() + 6) % 7; // 0 = Monday
  return d - dow * DAY;
}

export interface SeasonInfo {
  /** 1 is the season starting 2027-02-01; 0, -1 and so on are the blocks before it. */
  number: number;
  start: number;
  /** Exclusive. */
  end: number;
  /** 1 to 13. */
  weekOfSeason: number;
  weekStart: number;
  weekEnd: number;
}

export function seasonOf(ms: number, tz = JST, anchor = SEASON1_START): SeasonInfo {
  const ws = weekStart(ms, tz);
  const weeks = Math.round((ws - anchor) / WEEK);
  const idx = Math.floor(weeks / SEASON_WEEKS);
  const start = anchor + idx * SEASON_WEEKS * WEEK;
  return { number: idx + 1, start, end: start + SEASON_WEEKS * WEEK, weekOfSeason: weeks - idx * SEASON_WEEKS + 1, weekStart: ws, weekEnd: ws + WEEK };
}

/** The Monday starts of every week of the season up to and including the one containing `ms`. */
export function weekStartsThrough(ms: number, tz = JST, anchor = SEASON1_START): number[] {
  const s = seasonOf(ms, tz, anchor);
  return Array.from({ length: s.weekOfSeason }, (_, i) => s.start + i * WEEK);
}

/** This week's gap plus the carried share of the position the week before ended in. */
export function carryPosition(prev: number, weekGap: number, carry = CARRY): number {
  return weekGap + carry * prev;
}

/** Running positions for a season's weekly gaps, oldest first. The first week of a season starts from zero. */
export function positions(weekGaps: number[], carry = CARRY): number[] {
  const out: number[] = [];
  let p = 0;
  for (const g of weekGaps) { p = carryPosition(p, g, carry); out.push(p); }
  return out;
}
