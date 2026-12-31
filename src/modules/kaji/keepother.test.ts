import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Settings } from './model';

const sets = vi.hoisted(() => [] as { data: Record<string, unknown>; o: unknown }[]);
const updates = vi.hoisted(() => [] as Record<string, unknown>[]);
vi.mock('../../firebase', () => ({ db: {} }));
vi.mock('firebase/firestore', async (o) => ({
  ...(await o<typeof import('firebase/firestore')>()),
  doc: () => ({}), collection: () => ({}),
  deleteField: () => 'GONE',
  setDoc: async (_r: unknown, data: Record<string, unknown>, o: unknown) => { sets.push({ data, o }); },
  updateDoc: async (_r: unknown, data: Record<string, unknown>) => { updates.push(data); },
}));
const { saveSettings, rateEvent } = await import('./store');
const { DEFAULT_SETTINGS } = await import('./model');
beforeEach(() => { sets.length = 0; updates.length = 0; });

describe('saving one setting leaves what the other phone changed alone', () => {
  it('writes only the setting that changed', async () => {
    await saveSettings('h', 'a', { ...DEFAULT_SETTINGS, bufferMin: 25 }, DEFAULT_SETTINGS);
    expect(sets[0]).toEqual({ data: { bufferMin: 25 }, o: { mergeFields: ['bufferMin'] } });
  });
  it('replaces a changed list whole, and takes off a setting that is gone', async () => {
    const before: Settings = { ...DEFAULT_SETTINGS, targets: { a: 2, b: 1 } };
    const { targets: _t, ...rest } = before;
    await saveSettings('h', 'a', { ...rest, lunch: { from: '12:00', to: '13:00' } }, before);
    expect(sets[0]).toEqual({ data: { lunch: { from: '12:00', to: '13:00' }, targets: 'GONE' }, o: { mergeFields: ['lunch', 'targets'] } });
  });
  it('writes nothing when nothing changed', async () => {
    await saveSettings('h', 'a', { ...DEFAULT_SETTINGS }, DEFAULT_SETTINGS);
    expect(sets).toEqual([]);
  });
});

describe('rating a chore again', () => {
  it('takes off a face he took off', async () => {
    await rateEvent('h', 'e', { effort: undefined, dislike: 2 });
    expect(updates[0]).toMatchObject({ effort: 'GONE', dislike: 2 });
  });
  it('keeps the faces when only the minutes are sent', async () => {
    await rateEvent('h', 'e', { minutes: 12 });
    expect(Object.keys(updates[0]!).sort()).toEqual(['minutes', 'ratedAt']);
  });
});
