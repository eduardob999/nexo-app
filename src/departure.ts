import { itemOf, nowIn, daysBetween } from './agenda';
import { placeLabel } from './cardmeta';
import { isTrip } from './trips';
import { optionId } from './tripOptions';
import type { Card, PlanSide, TrainOption } from './types';

/**
 * Depart: routes counted from the minute he taps, for a trip whose leaving time has passed. His words, 26 December: "a depart button
 * that appears when I'm late so that it creates custom late departure routes for that time". The PC looks them up
 * (PM relaunch/depart.py) and answers in the document he asked with, users/{uid}/departs/{cardId}.
 */
export interface LateRoute extends TrainOption { /** Minutes behind the hour he was due there; below zero he is ahead. */ lateMin?: number }
export interface DepartDoc { status: 'asked' | 'looking' | 'ready' | 'error'; at: string; from?: string; due?: string | null; options?: LateRoute[]; error?: string }

/** After the planned arrival the button stays this long: whoever has not left by then may still go. */
const AFTER_MIN = 90;
/** Without a planned arrival, the trip is taken to last this long. */
const NO_ARRIVAL_MIN = 60;
/** The PC takes a tap up within a second or two, and has every answer within some ten. */
export const PICKED_UP_MS = 10_000;
export const ANSWER_MS = 45_000;
/** Routes older than this are for a moment that has gone. */
export const STALE_MS = 15 * 60_000;

/** The leaving time he is late for, as a key to remember "On my way" by, or null when there is nothing to depart from. */
export function lateFor(card: Card, now: Date): string | null {
  if (!isTrip(card) || card.status === 'done' || card.ready || !card.plan?.out) return null;
  const i = itemOf(card);
  if (!i || i.start === null) return null;
  const { day, min } = nowIn(now);
  const t = min - daysBetween(day, i.day) * 1440;
  const { arrive, backLeave } = i.trip ?? {};
  if (t <= i.start || t >= (arrive ?? i.start + NO_ARRIVAL_MIN) + AFTER_MIN || (backLeave !== undefined && t >= backLeave)) return null;
  return `${card.id} ${i.day} ${i.start}`;
}

export type DepartView = { kind: 'idle' } | { kind: 'looking'; from?: string | undefined } | { kind: 'routes'; doc: DepartDoc; more: boolean } | { kind: 'failed'; text: string };

/** What to show for the document as it is at `now` (milliseconds). */
export function departView(d: DepartDoc | null, now: number): DepartView {
  const age = d ? now - Date.parse(d.at) : 0;
  if (!d || !(age < STALE_MS)) return { kind: 'idle' };
  if (d.status === 'error') return { kind: 'failed', text: d.error ?? 'The routes could not be worked out.' };
  if (d.options?.length) return { kind: 'routes', doc: d, more: d.status === 'looking' && age < ANSWER_MS };
  if (d.status === 'asked' && age > PICKED_UP_MS) return { kind: 'failed', text: 'Your PC has not answered. It may be off, or your phone has no signal.' };
  if (age > ANSWER_MS || d.status === 'ready') return { kind: 'failed', text: 'The lookup did not finish.' };
  return { kind: 'looking', from: d.from };
}

export function lateText(n: number | undefined): string {
  if (n === undefined) return '';
  const a = Math.abs(n), t = a >= 60 ? `${Math.floor(a / 60)} h${a % 60 ? ` ${a % 60} min` : ''}` : `${a} min`;
  return n > 0 ? `${t} late` : n < 0 ? `${t} early` : 'on time';
}

const mins = (s: string | undefined): number => { const m = /^(\d{1,2}):(\d{2})$/.exec(s ?? ''); return m ? Number(m[1]) * 60 + Number(m[2]) : Number.NaN; };
/** Whether a start has gone by, on a clock that may have passed midnight. */
export const missed = (start: string, now: Date): boolean => { const d = nowIn(now).min - mins(start); return ((d + 2160) % 1440) - 720 > 0; };

/** The way back is kept. When he would now arrive after it leaves, it says so. */
export function backClash(card: Card, arrive: string, backLeave: string | undefined): string {
  const b = mins(backLeave), a = mins(arrive), s = mins(card.plan?.out?.leave);
  if ([a, b, s].some(Number.isNaN)) return '';
  const on = (x: number) => (x < s ? x + 1440 : x);
  return on(a) >= on(b) ? `You arrive after your way back leaves (${backLeave}). Pick a later one on the card.` : '';
}

/** From where the phone is to the place, live. It needs neither the PC nor a plan. */
export function liveMap(card: Card): string | null {
  const to = placeLabel(card) ?? card.plan?.to;
  if (!to || /^https?:/i.test(to) || /^\s*home\b/i.test(to)) return null;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(to)}&travelmode=transit`;
}

/** The way there with a late route in it, the same as the PC writes it (sync_core.py, _tripdepart). A trip with no list keeps its plan as the first one. */
export function withLate(out: PlanSide | null | undefined, o: TrainOption): TrainOption[] {
  const had = out?.options?.length ? out.options : out?.leave && out.arrive ? [{ id: 'planned', start: out.leave, leave: out.leave, arrive: out.arrive, txt: 'As planned', pick: true, steps: [] }] : [];
  const at = (x: TrainOption) => mins(x.start ?? x.leave) || 0;
  return [...had.filter((x) => optionId(x) !== o.id), o].sort((a, b) => at(a) - at(b));
}
