import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Snap = { data: () => unknown; metadata: { fromCache: boolean; hasPendingWrites: boolean } };
let tell: (s: Snap) => void = () => {};
const setDoc = vi.fn(() => Promise.resolve());
vi.mock('./firebase', () => ({ db: {} }));
vi.mock('firebase/firestore', () => ({ doc: (...p: unknown[]) => p.slice(1).join('/'), deleteField: () => 'DELETE', setDoc: (...a: unknown[]) => (setDoc as (...x: unknown[]) => Promise<void>)(...a), onSnapshot: (_r: unknown, _o: unknown, f: (s: Snap) => void) => { tell = f; return () => {}; } }));

const snap = (seen: Record<string, string> | null, fromCache = false, hasPendingWrites = false): Snap => ({ data: () => (seen ? { seen } : undefined), metadata: { fromCache, hasPendingWrites } });

describe('sharing what he has seen', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: Date.parse('2026-12-31T12:00:00Z') }); vi.resetModules(); setDoc.mockClear();
    const kept = new Map<string, string>();
    const win = Object.assign(new EventTarget(), { localStorage: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); } } });
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible' }));
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

  it('writes several opened cards once, only after the server has answered, and its own echo starts nothing', async () => {
    const { syncSeen } = await import('./seensync');
    const { markSeen } = await import('./seen');
    syncSeen('u');
    tell(snap(null, true)); markSeen('a'); vi.advanceTimersByTime(20_000);
    expect(setDoc).toHaveBeenCalledTimes(0);
    tell(snap(null)); markSeen('b'); vi.advanceTimersByTime(20_000);
    expect(setDoc).toHaveBeenCalledTimes(1);
    const [path, body, how] = setDoc.mock.calls[0] as unknown as [string, { seen: Record<string, string> }, unknown];
    expect([path, Object.keys(body.seen), how]).toEqual(['users/u/meta/seen', ['a', 'b'], { merge: true }]);
    tell(snap(body.seen, false, true)); tell(snap(body.seen)); vi.advanceTimersByTime(20_000);
    expect(setDoc).toHaveBeenCalledTimes(1);
  });
  it('takes in what another device saw without writing it back', async () => {
    const { syncSeen } = await import('./seensync');
    const { SEEN_EVENT, seenTimes } = await import('./seen');
    const heard: unknown[] = [];
    window.addEventListener(SEEN_EVENT, (e) => heard.push((e as CustomEvent).detail));
    syncSeen('u'); tell(snap({ c: '2026-12-31T11:00:00Z' })); vi.advanceTimersByTime(20_000);
    expect(seenTimes()).toEqual({ c: '2026-12-31T11:00:00Z' });
    expect(heard).toEqual(['remote']);
    expect(setDoc).not.toHaveBeenCalled();
  });
  it('does not count a card left open while he is away until he is back', async () => {
    const { whenHere } = await import('./here');
    const f = vi.fn();
    whenHere(f); expect(f).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(120_000); whenHere(f); const back = whenHere(f); back(); expect(f).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new Event('pointermove')); expect(f).toHaveBeenCalledTimes(2);
  });
});
