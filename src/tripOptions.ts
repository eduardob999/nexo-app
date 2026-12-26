import type { PlanSide, TrainOption, TripStep } from './types';

/** The id an itinerary is chosen by. Options from before ids existed are told apart by their times. */
export const optionId = (o: TrainOption): string => o.id ?? `${o.leave}-${o.arrive}`;
const startOf = (o: TrainOption): string => o.start ?? o.leave;

export interface OptionRow extends TrainOption { kind: 'early' | 'pick' | 'later' | 'plain'; oid: string; startAt: string; selected: boolean }

function valid(options: TrainOption[] | undefined): TrainOption[] {
  return Array.isArray(options) ? options.filter((o) => o && o.leave && o.arrive).map(door) : [];
}

/**
 * A journey that arrives where he is going. Some cards carry the train's arrival and the walk after it as a last step, so a trip
 * read "arrive 10:27" with eight minutes still to walk. The id keeps the times it was made from.
 */
function door(o: TrainOption): TrainOption {
  const last = o.steps?.[o.steps.length - 1];
  const train = o.steps?.filter((s) => s.kind === 'train').pop();
  if (!last || !train || last === train || !/^\d\d:\d\d$/.test(last.end ?? '') || o.arrive !== train.alight || last.end === o.arrive) return o;
  return { ...o, id: optionId(o), arrive: last.end as string };
}

/** The itinerary the ticket is drawn from: the one he chose, else the planned one, else the first. */
export function chosen(side: PlanSide | null | undefined, selected?: string | undefined): TrainOption | undefined {
  const list = valid(side?.options);
  const want = selected ?? side?.selected;
  return list.find((o) => want !== undefined && optionId(o) === want) ?? list.find((o) => o.pick) ?? list[0];
}

/** The options as rows, each marked earlier or later than the planned one, with the chosen one flagged. Without a planned one they are all plain. */
export function optionRows(options: TrainOption[] | undefined, selected?: string): OptionRow[] {
  const list = valid(options);
  const at = list.findIndex((o) => o.pick);
  const sel = list.find((o) => selected !== undefined && optionId(o) === selected) ?? (at >= 0 ? list[at] : list[0]);
  return list.map((o, i) => ({
    ...o, txt: o.txt ?? '', oid: optionId(o), startAt: startOf(o), selected: o === sel,
    kind: at < 0 ? 'plain' : i === at ? 'pick' : i < at ? 'early' : 'later',
  }));
}

/** What to call the first move: "Leave the lab", "Leave the dojo", "Leave home", else plain "Start". */
export function startLabel(first: TripStep | undefined): string {
  const from = `${first?.from ?? ''}`;
  if (/lab/i.test(from)) return 'Leave the lab';
  if (/dojo|園山/i.test(from)) return 'Leave the dojo';
  if (/home|自宅/i.test(from)) return 'Leave home';
  return 'Start';
}

export interface Headline { option: TrainOption; startLabel: string; start: string; board?: string; arrive: string; steps: TripStep[] }

/** The three times that matter, each named: when to start moving, when to board the first train, when he arrives. Undefined when there are no options. */
export function effective(side: PlanSide | null | undefined, selected?: string): Headline | undefined {
  const option = chosen(side, selected);
  if (!option) return undefined;
  const steps = option.steps ?? [];
  const board = steps.find((s) => s.kind === 'train')?.board;
  return { option, startLabel: startLabel(steps[0]), start: startOf(option), ...(board ? { board } : {}), arrive: option.arrive, steps };
}

/** The lines he rides on one way, by the itinerary chosen. */
export const linesOf = (side: PlanSide | null | undefined): string[] => (effective(side)?.steps ?? []).flatMap((s) => (s.kind === 'train' && s.line ? [s.line] : []));

/** How long before it departs to be at the stop, when the way to it is not in the plan. */
export const AT_STOP_MIN = 5;
export interface FirstRide { word: 'Bus' | 'Train'; at: string; by: string; stop?: string }
/**
 * A journey that begins with the vehicle itself, with no walk to it: the campus shuttle. Its time is a departure, and "Leave 11:00"
 * for a shuttle that departs at 11:00 is how it is missed (found on the trip of 25 December). Undefined when the first step is his own.
 */
export function firstRide(side: PlanSide | null | undefined, selected?: string): FirstRide | undefined {
  const h = effective(side, selected), s = h?.steps[0];
  const m = /^(\d{1,2}):(\d{2})$/.exec(s?.board ?? '');
  if (!h || !s || s.kind !== 'train' || !m) return undefined;
  const by = Math.max(0, Number(m[1]) * 60 + Number(m[2]) - AT_STOP_MIN);
  const stop = side?.legs?.find((l) => l.t === s.board)?.txt ?? undefined;
  return { word: /bus|shuttle|バス/i.test(s.line ?? '') ? 'Bus' : 'Train', at: s.board as string, by: `${String(Math.floor(by / 60)).padStart(2, '0')}:${String(by % 60).padStart(2, '0')}`, ...(stop ? { stop } : {}) };
}

/** A bare number becomes "platform 1"; anything else the lookup gave ("1番線") is shown as it came. */
const pf = (p: string | null | undefined): string => (p ? (/^\d+$/.test(p) ? `platform ${p}` : p) : '');

/** One line on the timeline. Platform appears only when the lookup supplied one. */
export interface StepLine { label: string; time: string; text: string; sub: string; kind: TripStep['kind'] | 'arrive'; map?: string | undefined; path?: string | undefined }

export function stepLines(h: Headline): StepLine[] {
  const out: StepLine[] = [];
  const lastTrain = h.steps.map((s) => s.kind).lastIndexOf('train');
  h.steps.forEach((s, i) => {
    const first = i === 0;
    if (s.kind === 'bike' || s.kind === 'walk') {
      const verb = s.kind === 'bike' ? 'Bike' : 'Walk';
      const route = [s.from ? `from ${s.from}` : '', s.to ? `to ${s.to}` : ''].filter(Boolean).join(' ');
      out.push({ kind: s.kind, label: first ? 'Start' : verb, time: s.start ?? (first ? h.start : ''), text: s.txt ?? `${verb} ${route}`.trim(), sub: s.min && !(s.txt ?? '').includes(String(s.min)) ? `${s.min} min` : '', map: mapHref(s.map), path: s.path });
    } else if (s.kind === 'train') {
      const platform = pf(s.platform);
      const toward = s.toward ? `for ${s.toward}` : '';
      const bus = busNumber(s.line), via = bus ? /via \S+/.exec(s.note ?? '')?.[0] ?? '' : '';
      out.push({ kind: 'train', label: 'Board', time: s.board ?? '', text: [bus ? `Bus ${bus} (${s.line?.split(' ')[0]})` : s.line, toward].filter(Boolean).join(' '), sub: [s.from ? `at ${s.from}` : '', platform, s.alight ? `arrives ${s.alight}${s.to ? ` at ${s.to}` : ''}` : '', via].filter(Boolean).join(' · ') });
    } else {
      const plat = s.from_platform || s.to_platform ? `${pf(s.from_platform) || '?'} to ${pf(s.to_platform) || '?'}` : '';
      out.push({ kind: 'change', label: 'Change', time: '', text: `Change at ${s.at ?? s.from ?? ''}`.trim(), sub: [s.wait_min !== undefined ? `${s.wait_min} min` : '', plat].filter(Boolean).join(' · ') });
    }
    // Off the train, and with a walk after it the place itself comes last: one line used to give the walk's end as the station's time.
    if (i === lastTrain) out.push({ kind: 'arrive', label: i === h.steps.length - 1 ? 'Arrive' : 'Get off', time: i === h.steps.length - 1 ? h.arrive : s.alight ?? '', text: s.to ?? '', sub: '' });
    else if (i > lastTrain && lastTrain >= 0 && i === h.steps.length - 1) out.push({ kind: 'arrive', label: 'Arrive', time: h.arrive, text: s.to ?? '', sub: '' });
  });
  return out;
}

/**
 * The route grid. His words on nmxnv0db5ok0: "I should be able to select from a grid which of the multiple choices I
 * will use, let a column be the same thing, like all keihan", looking "as much as you can like the google maps route
 * selection". So every itinerary is filed under the operators it rides, in order ("Keihan", "JR + Keihan"), one column
 * each, and each cell carries what a Google Maps route card does: start and arrival, duration, transfers and the
 * lines as coloured chips.
 */
export function operatorOf(line: string | undefined): string {
  const l = `${line ?? ''}`;
  if (/バス|\bbus\b/i.test(l)) return 'Bus';      // before the companies: 京都市営バス is not the subway, 京阪バス is not on the Keihan pass
  if (/京阪|keihan/i.test(l)) return 'Keihan';
  if (/ＪＲ|JR|ジェイアール/i.test(l)) return 'JR';
  if (/近鉄|kintetsu/i.test(l)) return 'Kintetsu';
  if (/阪急|hankyu/i.test(l)) return 'Hankyu';
  if (/地下鉄|市営|subway|烏丸線|東西線/i.test(l)) return 'Subway';
  if (/叡電|叡山/i.test(l)) return 'Eiden';
  if (/嵐電|京福/i.test(l)) return 'Randen';
  return l.split(/[\s(（]/)[0] || 'Train';
}

/**
 * A chip colour per line. Placeholders close to each operator's own livery; a line with its own colour (the JR Nara
 * line is brown on station signs) gets that one. Unknown lines are slate.
 */
export function lineColor(line: string | undefined): string {
  const l = `${line ?? ''}`;
  if (/奈良線/.test(l)) return '#9a6b2f';
  if (/京阪宇治線/.test(l)) return '#2f7d4f';
  const op = operatorOf(l);
  return ({ Keihan: '#1d4f91', JR: '#0b72b9', Kintetsu: '#c8102e', Hankyu: '#6d1f2b', Subway: '#0f8a4b', Eiden: '#b5651d', Randen: '#7a3e9d', Bus: '#b45309' } as Record<string, string>)[op] ?? '#475569';
}

/** The number on the front of a city bus: "京都市営バス 37号系統" gives "37". */
const busNumber = (line: string | undefined): string | undefined => /バス.*?(\d+)号/.exec(`${line ?? ''}`)?.[1];

/** The short name a chip carries: the line without its operator prefix where that leaves something ("宇治線", "本線特急"). */
export function chipLabel(line: string | undefined): string {
  const l = `${line ?? ''}`.trim();
  const bus = busNumber(l);
  if (bus) return `Bus ${bus}`;
  const short = l.replace(/^(京都市営(?!バス)|京阪|ＪＲ|JR|近鉄|阪急)/, '').replace(/ (bus|line)$/i, '');
  return short || l || 'Train';
}

/** The column an itinerary belongs to: the operators it rides, in order, each once. */
export function routeKey(o: TrainOption): string {
  const ops: string[] = [];
  for (const s of o.steps ?? []) if (s.kind === 'train') { const op = operatorOf(s.line); if (!ops.includes(op)) ops.push(op); }
  if (ops.length) return ops.join(' + ');
  const t = `${o.txt ?? ''}`;
  const OPS = /京阪|ＪＲ|JR|近鉄|阪急|地下鉄|バス|bus/i;
  if (OPS.test(t)) return t.split(/,\s*/).filter((p) => OPS.test(p)).map(operatorOf).filter((v, i, a) => a.indexOf(v) === i).join(' + ');
  return 'Train';
}

const mins = (hhmm: string | undefined): number => {
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm ?? '');
  return m ? Number(m[1]) * 60 + Number(m[2]) : Number.NaN;
};

/** Door-to-door minutes, from when he starts moving to arrival. A journey past midnight still counts forward. */
export function durationMin(o: TrainOption): number | null {
  const a = mins(startOf(o)); const b = mins(o.arrive);
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return b >= a ? b - a : b + 1440 - a;
}

export function durationText(n: number | null): string {
  if (n === null) return '';
  return n >= 60 ? `${Math.floor(n / 60)} h ${n % 60} min` : `${n} min`;
}

/** How many times he changes trains. */
export function transfers(o: TrainOption): number {
  const steps = o.steps ?? [];
  const changes = steps.filter((s) => s.kind === 'change').length;
  const trains = steps.filter((s) => s.kind === 'train').length;
  return Math.max(changes, trains - 1, 0);
}

/** "¥460", or "¥540 (JR 240, Keihan 300)" when two companies are paid: his pass covers one of them. */
export function fareText(o: TrainOption): string {
  if (typeof o.fare !== 'number' || !(o.fare > 0)) return '';
  if (typeof o.pay === 'number' && o.pay < o.fare) return `¥${o.pay.toLocaleString('en')} with your pass (full ¥${o.fare.toLocaleString('en')})`;
  const parts = Array.isArray(o.fares) ? o.fares.filter((p) => p?.co && p.yen > 0) : [];
  return `¥${o.fare.toLocaleString('en')}${parts.length > 1 ? ` (${parts.map((p) => `${p.co} ${p.yen}`).join(', ')})` : ''}`;
}

/** What he really pays for a journey, null when no fare is known. */
export const costOf = (o: TrainOption | undefined): number | null => (typeof o?.pay === 'number' ? o.pay : typeof o?.fare === 'number' ? o.fare : null);

/** Both ways together, from the journeys the ticket is showing. Null unless every way has a known fare. */
export function tripCost(plan: { out?: PlanSide | null | undefined; back?: PlanSide | null | undefined }, sel: { out?: string | undefined; back?: string | undefined }): number | null {
  const sides = (['out', 'back'] as const).filter((k) => plan[k]?.options?.length);
  const each = sides.map((k) => costOf(optionRows(plan[k]?.options, sel[k]).find((r) => r.selected)));
  return each.length === 2 && each.every((x) => x !== null) ? each.reduce<number>((a, b) => a + (b ?? 0), 0) : null;
}

/** Only a Google Maps address is ever made into a link. */
export const mapHref = (u: string | undefined): string | undefined => (u?.startsWith('https://www.google.com/maps/') ? u : undefined);

export interface RouteColumn { key: string; color: string; rows: OptionRow[]; fastest: number | null }

/**
 * The rows filed into columns. The planned route's column comes first, the others in the order they appear; each column's rows run by start time, and `fastest` is that column's shortest trip.
 */
export function routeColumns(rows: OptionRow[]): RouteColumn[] {
  const cols = new Map<string, RouteColumn>();
  const main = rows.find((r) => r.kind === 'pick');
  const ends = (o: TrainOption | undefined) => { const t = (o?.steps ?? []).filter((s) => s.kind === 'train'); return [t[0]?.from ?? '', t[t.length - 1]?.to ?? '']; };
  const [from, to] = ends(main);
  for (const r of rows) {
    // The same company to or from another station, nearer to the place, is another way to go: "Keihan, Kita".
    const [a, b] = ends(r), base = routeKey(r);
    const other = main && base === routeKey(main) ? (b && b !== to ? b : a && a !== from ? a : '') : '';
    const key = other ? `${base}, ${other.replace(/[(（].*$/, '')}` : base;
    let c = cols.get(key);
    if (!c) {
      const firstTrain = (r.steps ?? []).find((s) => s.kind === 'train');
      c = { key, color: lineColor(firstTrain?.line ?? r.txt), rows: [], fastest: null };
      cols.set(key, c);
    }
    c.rows.push(r);
  }
  for (const c of cols.values()) {
    c.rows.sort((a, b) => mins(a.startAt) - mins(b.startAt));
    const ds = c.rows.map(durationMin).filter((d): d is number => d !== null);
    c.fastest = ds.length ? Math.min(...ds) : null;
  }
  const all = [...cols.values()], planned = (c: RouteColumn) => c.rows.some((r) => r.kind === 'pick');
  return [...all.filter(planned), ...all.filter((c) => !planned(c))];
}

/** Whether a direction is over: its arrival, on the card's own day in Japan, has passed. Unknown times are never over. */
export function legOver(due: string | null | undefined, start: string | undefined, arrive: string | undefined, now: number): boolean {
  const t = Date.parse(due ?? '');
  if (!Number.isFinite(t) || !/^\d\d:\d\d$/.test(arrive ?? '')) return false;
  const day = new Date(t + 9 * 3600_000).toISOString().slice(0, 10);
  const end = Date.parse(`${day}T${arrive}:00+09:00`);
  return now >= (start && start > arrive! ? end + 86_400_000 : end);     // a last train may arrive after midnight
}
