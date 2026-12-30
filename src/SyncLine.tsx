import { useEffect, useState, useSyncExternalStore } from 'react';
import { OutboxLine } from './OutboxLine';
import type { OutboxInfo } from './outbox';

/** The heartbeat of the sync. `cache` while it is only the copy saved on the phone; `since` is when the app started waiting. */
export interface SyncState { at: number | null | undefined; cache: boolean; since: number; outbox: OutboxInfo | null }

/** Kept outside the app's state: it changes every few minutes and only the one line below shows it. */
export function syncStore() {
  let now: SyncState = { at: undefined, cache: true, since: Date.now(), outbox: null };
  const heard = new Set<() => void>();
  return {
    get: () => now,
    set: (patch: Partial<SyncState>) => { now = { ...now, ...patch }; heard.forEach((f) => f()); },
    listen: (f: () => void) => { heard.add(f); return () => { heard.delete(f); }; },
  };
}

/**
 * The sync service writes a heartbeat every few minutes. Five minutes without one means changes made here are saved but
 * not reaching Nexo, and the screen should say so rather than look healthy. A heartbeat that is only the saved copy is not
 * evidence the sync stopped: give the server 20 seconds to answer before saying anything, and then say so, since a phone
 * that cannot reach the server really is behind.
 */
export const isLate = (s: SyncState, clock: number): boolean => s.at !== undefined && (s.cache ? clock - s.since > 20_000 : s.at === null || clock - s.at > 5 * 60_000);

export function SyncLine({ store }: { store: ReturnType<typeof syncStore> }) {
  const s = useSyncExternalStore(store.listen, store.get);
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => { const t = window.setInterval(() => setClock(Date.now()), 5_000); return () => window.clearInterval(t); }, []);
  return isLate(s, clock)
    ? <p className="sync-warn" role="status">Sync is behind, or you are offline. Changes are saved here and reach Nexo when it catches up.</p>
    : <OutboxLine info={s.outbox} now={clock} />;
}
