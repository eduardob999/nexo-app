import { describe, expect, it } from 'vitest';
import { SECOND, secondOf, SEED } from './catalog';

describe('seed catalog', () => {
  it('holds all twenty chores with unique ids and their names', () => {
    expect(SEED).toHaveLength(20);
    expect(new Set(SEED.map((s) => s.id)).size).toBe(20);
    for (const s of SEED) expect(s.names.en.length).toBeGreaterThan(1);
  });
  it('depends only on chores that exist, and fixed chores have a window', () => {
    const ids = new Set(SEED.map((s) => s.id));
    for (const s of SEED) {
      if (s.after) expect(ids.has(s.after.taskId)).toBe(true);
      if (s.mode === 'fixed') expect(s.window).toBeDefined();
    }
  });
  it('has no em dashes in any name', () => {
    for (const s of SEED) for (const n of Object.values(s.names)) expect(n.includes('—')).toBe(false);
  });
});

describe('chores of the second person', () => {
  it('gives sorting and hanging the clothes to that person alone', () => {
    for (const id of ['ropa', 'guindar']) expect(SEED.find((s) => s.id === id)!.who).toEqual([SECOND]);
    expect(SEED.filter((s) => s.who?.length).map((s) => s.id).sort()).toEqual(['guindar', 'ropa']);
  });
  it('finds who that is in the household, and nobody when it is not two people', () => {
    expect(secondOf([{ uid: 'x', role: 'owner' }, { uid: 'y', role: 'member' }])).toBe('y');
    expect(secondOf([{ uid: 'x', role: 'owner' }])).toBeUndefined();
    expect(secondOf([{ uid: 'x', role: 'owner' }, { uid: 'y', role: 'member' }, { uid: 'z', role: 'member' }])).toBeUndefined();
    expect(secondOf([])).toBeUndefined();
  });
});
