/** What the PC says about taps that have not gone through: the `outbox` field of meta/sync (PM relaunch/outbox_core.py). */
export interface OutboxInfo {
  waiting?: number;
  oldestAt?: string;
  oldestCard?: string | null;
  held?: string;
  failed?: { cardId?: string | null; draftId?: string; kind?: string; at: string }[];
  failedCount?: number;
}

const WAIT_MS = 10 * 60_000;
const NOUN: Record<string, string> = { reply: 'Your reply', add: 'A new card', draft: 'A draft change', tripselect: 'Your train choice', tripdepart: 'Your late route', later: 'A new date', checklist: 'A tick', attach: 'A file' };

/** The one line to show, or null. `seen` is the time of the newest failure he has already opened. */
export function outboxLine(o: OutboxInfo | null | undefined, now: number, seen = ''): { text: string; card: string | null; failedAt?: string; draft?: string } | null {
  const failed = (o?.failed ?? []).filter((f) => f.at > seen);
  const top = failed[0];
  if (top) {
    const n = Math.max(failed.length, seen ? 0 : o?.failedCount ?? 0);
    if (n === 1 && top.kind === 'join') return { text: 'The cards were not joined. They are as they were.', card: null, failedAt: top.at };
    if (n === 1 && top.kind === 'draft') return { text: 'Your change to a draft was not saved.', card: null, failedAt: top.at, draft: top.draftId ?? '' };
    return { text: n > 1 ? `${n} changes did not reach Nexo.` : `${NOUN[top.kind ?? ''] ?? 'A change'} did not reach Nexo.`, card: top.cardId ?? null, failedAt: top.at };
  }
  const late = o?.waiting && o.oldestAt ? now - Date.parse(o.oldestAt) : 0;
  if (!(late > WAIT_MS)) return null;
  const what = o?.waiting === 1 ? 'A change has' : `${o?.waiting} changes have`;
  return { text: `${what} waited ${Math.floor(late / 60_000)} min ${o?.held ? 'for Nexo to end its run' : 'to reach Nexo'}.`, card: o?.oldestCard ?? null };
}
