import { describe, expect, it } from 'vitest';
import { rows, sharedId, toMirror, toShared, trend, type SharedNight } from './sharedsleep';

const n = (uid: string, night: string, bed: string, wake: string | null, rating: number | null = null): SharedNight =>
  toShared(uid, { night, bed: `${night}T${bed}:00+09:00`.replace(`${night}T0`, `${next(night)}T0`), wake: wake ? `${next(night)}T${wake}:00+09:00` : null, rating }, 1);
function next(night: string): string { const d = new Date(`${night}T12:00:00+09:00`); d.setDate(d.getDate() + 1); return d.toISOString().slice(0, 10); }

describe('sleep for both (nmxvw24rq6di)', () => {
  it('copies only the nights that are missing or changed', () => {
    const own = [{ night: '2026-12-18', bed: '2026-12-18T23:30:00+09:00', wake: '2026-12-19T08:30:00+09:00', rating: 3 },
      { night: '2026-12-19', bed: '2026-12-19T23:00:00+09:00', wake: null, rating: null }];
    const shared = [toShared('a', own[0]!, 1)];
    const diff = toMirror('a', own, shared, 90, new Date('2026-12-20T12:00:00+09:00'));
    expect(diff.map((d) => d.id)).toEqual([sharedId('a', '2026-12-19')]);
    expect(toMirror('a', [{ ...own[0]!, rating: 5 }], shared, 90, new Date('2026-12-20T12:00:00+09:00'))).toHaveLength(1);
    expect(toMirror('b', own, shared, 90, new Date('2026-12-20T12:00:00+09:00'))).toHaveLength(2);
  });
  it('lists every night newest first with a cell per person', () => {
    const all = [n('a', '2026-12-18', '23:30', '08:30'), n('b', '2026-12-18', '23:00', '07:00'), n('a', '2026-12-19', '23:45', '09:00')];
    const r = rows(all, ['a', 'b']);
    expect(r.map((x) => x.night)).toEqual(['2026-12-19', '2026-12-18']);
    expect(r[1]!.cells['b']).toMatchObject({ bed: '23:00', wake: '07:00', hours: 8 });
    expect(r[0]!.cells['b']).toBeUndefined();
  });
  it('compares the last 14 nights with the 14 before', () => {
    const all = [n('a', '2026-12-18', '23:00', '07:00'), n('a', '2026-12-19', '23:00', '07:00'), n('a', '2026-12-01', '23:00', '06:00')];
    const tr = trend(all, 'a', '2026-12-19');
    expect(tr).toMatchObject({ nights: 2, hours: 8, bed: '23:00', wake: '07:00', hoursBefore: 7 });
  });
});
