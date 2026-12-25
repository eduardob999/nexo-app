import { describe, expect, it } from 'vitest';
import { chipLabel, fareText, legOver, mapHref, optionRows, routeColumns, tripCost } from './tripOptions';

const o = (leave: string, extra = {}) => ({ leave, arrive: '18:00', txt: 'the train', ...extra });

describe('train options on a ticket', () => {
  it('marks the ones before the planned train earlier and the ones after later', () => {
    const rows = optionRows([o('16:31'), o('16:43'), o('16:56', { pick: true }), o('17:07'), o('17:18')]);
    expect(rows.map((r) => r.kind)).toEqual(['early', 'early', 'pick', 'later', 'later']);
  });
  it('shows nothing when the card has none', () => {
    expect(optionRows(undefined)).toEqual([]);
    expect(optionRows([])).toEqual([]);
  });
  it('treats every row as plain when none is planned, and skips rows without times', () => {
    const rows = optionRows([o('16:31'), { leave: '', arrive: '' }, o('16:43')]);
    expect(rows.map((r) => r.kind)).toEqual(['plain', 'plain']);
  });
  it('keeps the late flag', () => {
    expect(optionRows([o('17:18', { pick: true }), o('17:32', { late: true })])[1]!.late).toBe(true);
  });
});

import { chosen, effective, firstRide, optionId, stepLines } from './tripOptions';
import type { PlanSide, TrainOption } from './types';

const itin = (id: string, start: string, board: string, arrive: string, extra: Partial<TrainOption> = {}): TrainOption => ({
  id, leave: start, start, arrive, txt: 'the train', ...extra,
  steps: [
    { kind: 'bike', from: 'North campus, lab', to: '北駅', start, end: board, min: 10, txt: 'Bike from the lab to 北駅 and park' },
    { kind: 'train', from: '北駅', to: '川口', board, alight: '17:07', line: '支線', toward: '川口', platform: '1' },
    { kind: 'change', at: '川口', wait_min: 4, from_platform: '1', to_platform: null },
    { kind: 'train', from: '川口', to: '中央四条', board: '17:11', alight: arrive, line: '本線 特急', toward: '北橋', platform: null },
  ],
});
const side: PlanSide = { options: [itin('a', '16:38', '16:48', '17:23'), itin('b', '16:49', '16:59', '17:25', { pick: true }), itin('c', '17:01', '17:11', '17:39')] };

describe('choosing a journey', () => {
  it('draws from the planned one until he picks another', () => {
    expect(effective(side)!.option.id).toBe('b');
    expect(chosen({ ...side, selected: 'c' })!.id).toBe('c');
  });
  it('falls back to the planned one when the chosen id is unknown or cleared', () => {
    expect(chosen({ ...side, selected: 'zz' })!.id).toBe('b');
    expect(chosen(side, '')!.id).toBe('b');
  });
  it('every headline time follows the chosen journey', () => {
    const before = effective(side)!;
    const after = effective(side, 'a')!;
    expect([before.start, before.board, before.arrive]).toEqual(['16:49', '16:59', '17:25']);
    expect([after.start, after.board, after.arrive]).toEqual(['16:38', '16:48', '17:23']);
    expect(after.startLabel).toBe('Leave the lab');
  });
  it('flags the chosen row and keeps earlier and later relative to the planned one', () => {
    const rows = optionRows(side.options, 'c');
    expect(rows.map((r) => r.selected)).toEqual([false, false, true]);
    expect(rows.map((r) => r.kind)).toEqual(['early', 'pick', 'later']);
  });
  it('lists every step with a label and shows a platform only when there is one', () => {
    const lines = stepLines(effective(side)!);
    expect(lines.map((l) => `${l.label} ${l.time}`)).toEqual(['Start 16:49', 'Board 16:59', 'Change ', 'Board 17:11', 'Arrive 17:25']);
    expect(lines[1]!.sub).toContain('platform 1');
    expect(lines[2]!.sub).toBe('4 min · platform 1 to ?');
    expect(lines[3]!.sub).not.toContain('platform');
  });
  it('uses leave-arrive as the id when an option has none, and keeps old plans without steps', () => {
    const old: TrainOption = { leave: '08:43', arrive: '09:13', pick: true };
    expect(optionId(old)).toBe('08:43-09:13');
    const h = effective({ options: [old] })!;
    expect(h.steps).toEqual([]);
    expect(h.startLabel).toBe('Start');
    expect(h.start).toBe('08:43');
  });
});

describe('what it costs', () => {
  it('takes the pass off, and adds both ways from the journeys shown', () => {
    expect(fareText(o('1:00', { fare: 460, pay: 240 }))).toBe('¥240 with your pass (full ¥460)');
    expect(fareText(o('1:00', { fare: 420, pay: 0 }))).toBe('¥0 with your pass (full ¥420)');
    const side = { options: [o('10:00', { id: 'a', fare: 460, pay: 240, pick: true }), o('10:10', { id: 'b', fare: 420, pay: 0 }), o('10:20', { id: 'c' })] };
    expect([tripCost({ out: side, back: side }, {}), tripCost({ out: side, back: side }, { back: 'b' }), tripCost({ out: side, back: side }, { back: 'c' }), tripCost({ out: side }, {})]).toEqual([480, 240, null, null]);
  });
  it('links to Google Maps only', () => {
    expect([mapHref('https://www.google.com/maps/dir/?api=1'), mapHref('https://example.com/'), mapHref(undefined)]).toEqual(['https://www.google.com/maps/dir/?api=1', undefined, undefined]);
  });
});

describe('other ways to go', () => {
  it('gives the station its own time when a walk follows, and the place the last one', () => {
    const train = { kind: 'train' as const, board: '10:00', alight: '10:20', from: 'Aoi', to: 'Kita', line: 'Green line' };
    const at = (steps: object[], arrive: string) => stepLines(effective({ options: [{ leave: '10:00', arrive, steps }] } as unknown as PlanSide)!).map((l) => [l.label, l.time, l.text]).slice(1);
    expect(at([train], '10:20')).toEqual([['Arrive', '10:20', 'Kita']]);
    expect(at([train, { kind: 'walk', start: '10:20', end: '10:35', min: 15, from: 'Kita', to: 'Hall', txt: 'Walk to Hall' }], '10:35')).toEqual([['Get off', '10:20', 'Kita'], ['Walk', '10:20', 'Walk to Hall'], ['Arrive', '10:35', 'Hall']]);
  });
  it('files the same company to a nearer station on its own', () => {
    const to = (x: string) => ({ steps: [{ kind: 'train' as const, line: '京阪本線', from: 'Aoi', to: x }] });
    const cols = routeColumns(optionRows([o('10:40', { ...to('Kita(Aoi line)'), arrive: '11:00' }), o('10:40', { ...to('Minami'), pick: true }), o('10:50', to('Minami'))]));
    expect(cols.map((c) => [c.key, c.rows.length])).toEqual([['Keihan', 2], ['Keihan, Kita', 1]]);
  });
  it('keeps the planned route first and says who is paid', () => {
    const ride = (line: string) => ({ steps: [{ kind: 'train' as const, line }] });
    const cols = routeColumns(optionRows([o('10:40', ride('ＪＲ奈良線')), o('10:50', { ...ride('京阪本線'), pick: true })]));
    expect(cols.map((c) => c.key)).toEqual(['Keihan', 'JR']);
    expect([fareText(o('1:00', { fare: 1540, fares: [{ co: 'JR', yen: 1240 }, { co: 'Keihan', yen: 300 }] })), fareText(o('1:00', { fare: 460, fares: [{ co: 'Keihan', yen: 460 }] })), fareText(o('1:00'))])
      .toEqual(['¥1,540 (JR 1240, Keihan 300)', '¥460', '']);
  });
});

describe('a journey that begins with the vehicle', () => {
  const side = (steps: unknown[], extra = {}): PlanSide => ({ leave: '11:00', arrive: '11:50', options: [{ id: 's', start: '11:00', leave: '11:00', arrive: '11:50', txt: '', steps }], ...extra }) as unknown as PlanSide;
  const bus = { kind: 'train', board: '11:00', alight: '11:50', from: 'North campus', to: 'South campus', line: 'Campus shuttle bus' };
  it('is a departure, with a time to be at the stop and where the stop is', () => {
    expect(firstRide(side([bus], { legs: [{ t: '11:00', txt: 'Shuttle from the main gate' }] }))).toEqual({ word: 'Bus', at: '11:00', by: '10:55', stop: 'Shuttle from the main gate' });
    expect(firstRide(side([{ ...bus, line: 'Green line', board: '09:02' }]))).toEqual({ word: 'Train', at: '09:02', by: '08:57' });
  });
  it('is not one when the walk there is in the plan, or there is no plan', () => {
    expect(firstRide(side([{ kind: 'walk', start: '10:50', min: 10 }, bus]))).toBeUndefined();
    expect(firstRide(undefined)).toBeUndefined();
  });
});

describe('legOver', () => {
  const at = (x: string) => Date.parse(`2026-11-10T${x}:00+09:00`);
  it('is over from the arrival on, by the day of the card in Japan', () => {
    const due = '2026-11-10T09:00:00+09:00';
    expect(legOver(due, '09:00', '10:15', at('10:14'))).toBe(false);
    expect(legOver(due, '09:00', '10:15', at('10:15'))).toBe(true);
    expect(legOver('2026-11-09T16:00:00Z', '01:00', '02:00', at('01:30'))).toBe(false);
  });
  it('reads an arrival past midnight as the next day, and an unknown time as not over', () => {
    expect(legOver('2026-11-10T23:30:00+09:00', '23:30', '00:20', at('23:50'))).toBe(false);
    for (const [d, a] of [[null, '10:00'], ['2026-11-10', undefined], ['x', '10:00']] as const) expect(legOver(d, '09:00', a, at('23:00'))).toBe(false);
  });
});

describe('the walk at the end counts', () => {
  const walk = { kind: 'walk' as const, from: '南町', to: 'Shop', start: '10:27', end: '10:35', min: 8 };
  const train = { kind: 'train' as const, from: '北町', to: '南町', board: '10:00', alight: '10:27' };
  const side = (arrive: string, steps = [train, walk] as TrainOption['steps']): PlanSide => ({ options: [{ leave: '10:00', arrive, steps: steps! }] });
  it('arrives at the door, not at the station', () => {
    expect(effective(side('10:27'))?.arrive).toBe('10:35');
    expect(optionRows(side('10:27').options)[0]).toMatchObject({ arrive: '10:35', oid: '10:00-10:27' });
  });
  it('leaves an arrival alone that already counts it, or has no walk', () => {
    expect(effective(side('10:35'))?.arrive).toBe('10:35');
    expect(effective(side('10:27', [train]))?.arrive).toBe('10:27');
  });
});

describe('chipLabel', () => {
  it('drops the operator and a closing "bus" or "line", which the column already says', () => {
    expect(['京阪本線', 'Campus shuttle bus', 'Bus', 'Red Line', ''].map(chipLabel)).toEqual(['本線', 'Campus shuttle', 'Bus', 'Red', 'Train']);
  });
});
