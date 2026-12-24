import { hm, itemOf, nowIn, addDays, type Item } from './agenda';
import { hourRuns } from './gear';
import { sunTimes, UJI } from './sky/sky';
import type { TodayInfo } from './strip';
import type { Card } from './types';

/**
 * The day ahead as data for DayAhead: the hours left, the weather in each, his timed things on top, and the few
 * sentences that follow from putting them together (rain on a journey, coming home in the dark, a cold return).
 */
export interface AheadEvent { id: string; at: number; end: number | null; time: string; title: string; place: string; kind: 'event' | 'leave' | 'back' | 'due'; feels: number | null; pop: number | null }
export interface Ahead {
  day: string; tomorrow: boolean;
  /** Minutes of the day the chart spans. */
  from: number; to: number;
  now: number | null; rise: number; set: number;
  hours: { h: number; feels: number | null; pop: number | null }[];
  events: AheadEvent[];
  lines: { tone: 'rain' | 'dark' | 'cold' | 'ok'; text: string }[];
}

interface Ride { from: number; to: number; home: boolean; bike: boolean }

const bikes = (c: Card, side: 'out' | 'back'): boolean => {
  const s = c.plan?.[side];
  return !!s?.options?.some((o) => o.steps?.some((x) => x.kind === 'bike'));
};
const minOfDay = (ms: number): number => Math.floor(((ms + UJI.tz * 60_000) % 86_400_000) / 60_000);

/** The legs of one item that take him outdoors, and the things to list. */
function read(i: Item): { rows: Omit<AheadEvent, 'feels' | 'pop'>[]; rides: Ride[] } {
  const c = i.card;
  const start = i.start as number;
  const base = { id: c.id, title: c.title ?? c.id, place: (c.place ?? '').trim() };
  if (i.kind !== 'trip') return { rows: [{ ...base, at: start, end: i.end, time: hm(start), kind: i.kind === 'due' ? 'due' : 'event' }], rides: [] };
  const t = i.trip ?? {};
  const rows: Omit<AheadEvent, 'feels' | 'pop'>[] = [{ ...base, at: start, end: t.arrive ?? null, time: hm(start), kind: 'leave' }];
  const rides: Ride[] = [{ from: start, to: t.arrive ?? start + 30, home: false, bike: bikes(c, 'out') }];
  if (t.backLeave !== undefined) {
    rows.push({ ...base, at: t.backLeave, end: t.backArrive ?? null, time: hm(t.backLeave), kind: 'back' });
    rides.push({ from: t.backLeave, to: t.backArrive ?? t.backLeave + 30, home: true, bike: bikes(c, 'back') });
  }
  return { rows, rides };
}

export function dayAhead(cards: Card[], info: TodayInfo | null | undefined, at: Date): Ahead {
  const { day: today, min: nowMin } = nowIn(at);
  const items = cards.filter((c) => c.status !== 'done' && c.for === 'you').map(itemOf).filter((i): i is Item => !!i && i.start !== null && i.kind !== 'notice' && i.kind !== 'any');
  const last = (i: Item) => Math.max(i.start as number, i.end ?? 0, i.trip?.backArrive ?? 0, i.trip?.arrive ?? 0);
  const left = items.some((i) => i.day === today && last(i) >= nowMin);
  const tomorrow = nowMin >= 21 * 60 && !left;
  const day = tomorrow ? addDays(today, 1) : today;

  const read_ = items.filter((i) => i.day === day).map(read);
  const after = tomorrow ? 0 : nowMin;
  const rows = read_.flatMap((r) => r.rows).filter((r) => Math.max(r.at, r.end ?? 0) >= after).sort((a, b) => a.at - b.at);
  const rides = read_.flatMap((r) => r.rides).filter((r) => r.to >= after).sort((a, b) => a.from - b.from);

  const w = info?.weather?.days?.find((d) => d.date === day);
  const feelsAt = (m: number) => w?.h?.feels?.[Math.min(23, Math.floor(m / 60))] ?? null;
  const popAt = (m: number) => w?.h?.pop?.[Math.min(23, Math.floor(m / 60))] ?? null;
  const events: AheadEvent[] = rows.map((r) => ({ ...r, feels: feelsAt(r.at), pop: popAt(r.at) }));

  const sun = sunTimes(Date.parse(`${day}T12:00:00+09:00`));
  const clock = (s: string | undefined, fallback: number) => (s && /^\d\d:\d\d/.test(s) ? Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5)) : minOfDay(fallback));
  const rise = clock(w?.sunrise, sun.rise);
  const set = clock(w?.sunset, sun.set);

  const firstAt = rows[0]?.at ?? 24 * 60;
  let from = tomorrow ? Math.min(6 * 60, firstAt) : Math.min(nowMin - 60, firstAt);
  const to = 24 * 60;
  from = Math.max(0, Math.min(Math.floor(from / 60) * 60, to - 8 * 60));
  const hours = [];
  for (let h = from / 60; h < 24; h++) hours.push({ h, feels: w?.h?.feels?.[h] ?? null, pop: w?.h?.pop?.[h] ?? null });

  return { day, tomorrow, from, to, now: tomorrow ? null : nowMin, rise, set, hours, events, lines: lines(events, rides, w, tomorrow ? 7 * 60 : nowMin, set) };
}

type Wx = NonNullable<NonNullable<TodayInfo['weather']>['days']>[number];

function lines(events: AheadEvent[], rides: Ride[], w: Wx | undefined, nowMin: number, set: number): Ahead['lines'] {
  const out: Ahead['lines'] = [];
  const pop = w?.h?.pop;
  const feels = w?.h?.feels;
  const h0 = Math.floor(nowMin / 60);
  if (pop) {
    const wet = (r: Ride) => { for (let h = Math.floor(r.from / 60); h <= Math.floor(Math.max(r.from, r.to - 1) / 60) && h < 24; h++) if ((pop[h] ?? 0) >= 50) return true; return false; };
    const hit = rides.find(wet);
    const runs = hourRuns(pop, 50, h0);
    const maybe = hourRuns(pop, 30, h0);
    if (hit) out.push({ tone: 'rain', text: `Rain on your way ${hit.home ? 'home' : 'out'} at ${hm(hit.from)}. ${hit.bike ? 'Rain jacket for the bicycle' : 'Take the umbrella'}.` });
    else if (runs) out.push({ tone: 'rain', text: `Rain ${runs}${rides.length ? ', your journeys stay dry' : ''}.` });
    else if (maybe) out.push({ tone: 'rain', text: `Rain possible ${maybe}.` });
    else out.push({ tone: 'ok', text: h0 >= 23 ? 'No rain tonight.' : 'No rain for the rest of the day.' });
  }
  const home = [...rides].reverse().find((r) => r.home);
  const bikeDark = rides.find((r) => r.bike && r.to > set);
  const lateEnd = [...events].reverse().find((e) => e.kind === 'event' && e.end !== null && e.end > set && e.place && !/^(online|anywhere|https?:)/i.test(e.place));
  if (bikeDark) out.push({ tone: 'dark', text: `Dark on the bicycle at ${hm(Math.max(bikeDark.from, set))}. Lights on.` });
  else if (home && home.to > set) out.push({ tone: 'dark', text: `Home at ${hm(home.to)}, after dark (sunset ${hm(set)}).` });
  else if (lateEnd) out.push({ tone: 'dark', text: `${lateEnd.title} ends ${hm(lateEnd.end as number)}, after dark.` });
  if (feels) {
    const at = (m: number) => feels[Math.min(23, Math.floor(m / 60))];
    const first = rides[0]?.from ?? nowMin;
    const back = home ? at(home.from) : undefined;
    const then = at(first);
    if (back != null && then != null && then - back >= 4) out.push({ tone: 'cold', text: `Feels ${back}° on the way back, ${then - back}° colder than at ${hm(first)}.` });
    else {
      let low = h0;
      for (let h = h0; h < 24; h++) if ((feels[h] ?? 99) < (feels[low] ?? 99)) low = h;
      const v = feels[low];
      if (v != null && v <= 8) out.push({ tone: 'cold', text: low === h0 ? `Feels ${v}° now, the coldest it gets from here.` : `Drops to a felt ${v}° at ${hm(low * 60)}.` });
    }
  }
  return out;
}
