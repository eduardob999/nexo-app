import { describe, expect, it } from 'vitest';
import { addItem, claimable, earlierBed, leisureToday, seedItems, toggleItem, type FreeDoc } from './leisure';
import type { PlannedItem } from './model';

const at = (s: string) => new Date(s).getTime();
const WED = '2026-12-23T';

describe('leisure (nmxvw6i8x14d)', () => {
  it('takes the earlier usual bedtime, past midnight included', () => {
    expect(earlierBed(['23:45', '22:40'])).toBe(22 * 60 + 40);
    expect(earlierBed(['00:30', '23:50'])).toBe(23 * 60 + 50);
    expect(earlierBed([null, '00:30'])).toBe(24 * 60 + 30);
    expect(earlierBed([])).toBe(23 * 60 + 30);
  });

  it('keeps tonight from 20:30 to half an hour before bed, at least an hour', () => {
    const l = leisureToday(at(`${WED}12:00:00`), ['23:45', '22:40'], []);
    expect(l.blocks).toEqual([{ start: 20 * 60 + 30, end: 22 * 60 + 10, label: 'Tonight' }]);
    const early = leisureToday(at(`${WED}12:00:00`), ['21:00'], []);
    expect(early.blocks[0]).toMatchObject({ start: 19 * 60 + 30, end: 20 * 60 + 30 });
  });

  it('adds an afternoon on weekends and drops blocks already over', () => {
    expect(leisureToday(at('2026-12-26T10:00:00'), ['23:30'], []).blocks.map((b) => b.label)).toEqual(['This afternoon', 'Tonight']);
    expect(leisureToday(at('2026-12-26T18:00:00'), ['23:30'], []).blocks.map((b) => b.label)).toEqual(['Tonight']);
  });

  it('names a chore the plan put inside play time', () => {
    const p: PlannedItem = { id: 'x', taskId: 'platos-cena', uid: 'a', start: at(`${WED}21:00:00`), end: at(`${WED}21:20:00`) };
    const q: PlannedItem = { ...p, id: 'y', start: at(`${WED}18:00:00`), end: at(`${WED}18:20:00`) };
    expect(leisureToday(at(`${WED}12:00:00`), ['23:30'], [p, q]).clashes.map((c) => [c.item.id, c.at])).toEqual([['x', '21:00']]);
  });

  it('lists only games still free, soonest ending first', () => {
    const g = (id: string, end: string) => ({ id, title: id, url: 'https://x', store: 'Epic', start: '2026-12-01T00:00:00Z', end });
    const doc: FreeDoc = { id: 'free-games', kind: 'kaji-free-games', checkedAt: 0, upcoming: [],
      current: [g('late', '2026-12-30T16:00:00Z'), g('gone', '2026-12-20T16:00:00Z'), g('soon', '2026-12-24T16:00:00Z')] };
    expect(claimable(doc, at('2026-12-22T12:00:00Z')).map((x) => x.id)).toEqual(['soon', 'late']);
    expect(claimable(null, 0)).toEqual([]);
  });

  it('seeds what they named and keeps the list free of doubles', () => {
    const s = seedItems('a', 'b', 1);
    expect(s.map((i) => [i.title, i.who])).toEqual([['Zelda: Tears of the Kingdom', 'a'], ['Animal Crossing', 'b'], ['Netflix together', 'both']]);
    expect(addItem(s, ' animal crossing ', 'b', 'game', 2)).toBe(s);
    const more = addItem(s, 'Mario Kart', 'both', 'game', 2);
    expect(more).toHaveLength(4);
    expect(toggleItem(more, more[3]!.id)[3]!.done).toBe(true);
  });
});
