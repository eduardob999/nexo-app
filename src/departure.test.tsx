import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { itemOf } from './agenda';
import { backClash, departView, lateFor, lateText, liveMap, missed, withLate, type DepartDoc } from './departure';
import { Today } from './Today';
import { chosen, optionRows } from './tripOptions';
import type { Card } from './types';

const on = (hm: string, day = '2026-11-05') => new Date(`${day}T${hm}:00+09:00`);
const trip: Card = {
  id: 't', title: 'Trip: leave 13:10', status: 'open', for: 'you', type: 'TRIP', due: '2026-11-05T13:10:00+09:00', place: 'Hall, 1-2 Hill Street',
  plan: { from: 'Lab', to: 'Hall', out: { leave: '13:10', arrive: '13:52', options: [{ id: 'a', start: '13:10', leave: '13:10', arrive: '13:52', pick: true, steps: [{ kind: 'train', board: '13:18', alight: '13:52', line: 'A' }] }] }, back: { leave: '18:00', arrive: '18:45' } },
};
const late = { id: 'd', start: '13:20', leave: '13:20', arrive: '14:10', steps: [{ kind: 'train' as const, board: '13:28', alight: '14:10', line: 'A' }] };
const draw = (c: Card, at: Date) => renderToStaticMarkup(<Today cards={[c]} now={at} fromCache={false} onDone={() => {}} onLater={() => {}} onReady={() => {}} onCallNexo={() => {}} />);

describe('when Depart is offered', () => {
  it('from the minute after the leaving time, until the trip is surely over', () => {
    expect([on('13:09'), on('13:10')].map((t) => lateFor(trip, t))).toEqual([null, null]);
    expect(lateFor(trip, on('13:11'))).toBeTruthy();
    expect(lateFor(trip, on('15:21'))).toBeTruthy();
    expect(lateFor(trip, on('15:22'))).toBeNull();
    expect(lateFor(trip, on('09:00', '2026-11-06'))).toBeNull();
  });
  it('not on a trip that is under way, finished, or whose way back has begun, nor on a card that is no trip', () => {
    expect(lateFor({ ...trip, ready: { at: 'x' } }, on('13:20'))).toBeNull();
    expect(lateFor({ ...trip, status: 'done' }, on('13:20'))).toBeNull();
    expect(lateFor({ ...trip, plan: { ...trip.plan, back: { leave: '14:00', arrive: '14:30' } } }, on('14:00'))).toBeNull();
    expect(lateFor({ ...trip, type: 'TASK' }, on('13:20'))).toBeNull();
  });
  it('is a button on the panel only then', () => {
    expect(draw(trip, on('13:05'))).not.toContain('>Depart</button>');
    expect(draw(trip, on('13:20'))).toContain('>Depart</button>');
  });
  it('comes back for the new leaving time once a late route is taken', () => {
    const out = trip.plan!.out!, c = { ...trip, plan: { ...trip.plan, out: { ...out, options: withLate(out, late), selected: 'd' } } };
    expect(itemOf(c)?.start).toBe(13 * 60 + 20);          // before the PC has moved the due time
    expect(lateFor(c, on('13:19'))).toBeNull();
    expect(lateFor(c, on('13:21'))).not.toBe(lateFor(trip, on('13:21')));
  });
});

describe('what the panel shows', () => {
  const at = '2026-11-05T04:20:00.000Z', t0 = Date.parse(at), d = (x: Partial<DepartDoc>): DepartDoc => ({ status: 'asked', at, ...x });
  it('waits, then says that the PC is silent', () => {
    expect(departView(null, t0).kind).toBe('idle');
    expect(departView(d({}), t0 + 3000).kind).toBe('looking');
    expect(departView(d({}), t0 + 11_000)).toMatchObject({ kind: 'failed', text: expect.stringContaining('PC') });
    expect(departView(d({ status: 'looking' }), t0 + 11_000).kind).toBe('looking');
    expect(departView(d({ status: 'looking' }), t0 + 46_000).kind).toBe('failed');
  });
  it('shows the first routes while the rest is looked up, and forgets them after a while', () => {
    expect(departView(d({ status: 'looking', options: [late] }), t0 + 2000)).toMatchObject({ kind: 'routes', more: true });
    expect(departView(d({ status: 'ready', options: [late] }), t0 + 60_000)).toMatchObject({ kind: 'routes', more: false });
    expect(departView(d({ status: 'ready', options: [late] }), t0 + 16 * 60_000).kind).toBe('idle');
    expect(departView(d({ status: 'error', error: 'No train' }), t0 + 5000)).toEqual({ kind: 'failed', text: 'No train' });
  });
});

describe('a late route on the card', () => {
  it('is chosen beside the planned one, and a trip with no list keeps its plan', () => {
    const list = withLate(trip.plan!.out, late);
    expect(list.map((o) => o.id)).toEqual(['a', 'd']);
    expect(chosen({ options: list }, 'd')?.arrive).toBe('14:10');
    expect(optionRows(list, 'd').find((r) => r.kind === 'pick')?.oid).toBe('a');
    expect(withLate({ leave: '09:35', arrive: '09:55' }, late).map((o) => [o.id, !!o.pick])).toEqual([['planned', true], ['d', false]]);
    expect(withLate({ options: list }, late)).toHaveLength(2);
  });
  it('is described in words', () => {
    expect([23, 0, -5, 60, 95, undefined].map(lateText)).toEqual(['23 min late', 'on time', '5 min early', '1 h late', '1 h 35 min late', '']);
    expect([missed('13:19', on('13:20')), missed('13:20', on('13:20')), missed('00:05', on('23:58')), missed('23:58', on('00:05'))]).toEqual([true, false, false, true]);
  });
  it('keeps the way back and says when it no longer fits', () => {
    expect(backClash(trip, '17:59', '18:00')).toBe('');
    expect(backClash(trip, '18:10', '18:00')).toContain('18:00');
    expect(backClash(trip, '00:20', '18:00')).toContain('18:00');
  });
  it('links to live directions, never to home', () => {
    expect(liveMap(trip)).toContain('destination=Hall');
    expect(liveMap({ ...trip, place: 'Home' })).toBeNull();
  });
});
