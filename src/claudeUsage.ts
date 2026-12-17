/**
 * The two Claude plan usage bars Claude Code used to show bottom right. His words, 2026-12-17 (nmxr6xn79zh8): "I used to
 * check usage claude on a button at bottom right on calude code, that feature is gone and I check a lot". The sync
 * service reads the numbers from Anthropic every five minutes (PM/relaunch/usage_core.py, no tokens spent) and writes
 * only percentages and reset times to meta/claudeUsage. This file turns that document into what the panel shows.
 */
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from './firebase';

export interface UsageBar { pct: number; resetsAt: string | null }
export interface UsageDoc { fiveHour?: UsageBar | null; sevenDay?: UsageBar | null; asOf?: string; error?: string | null; errorAt?: string }

export interface BarView { label: string; pct: number; width: number; level: 'ok' | 'warn' | 'high'; resets: string }
export interface UsageView { bars: BarView[]; asOf: string; stale: boolean; error: string | null }

const STALE_MS = 15 * 60_000;   // three missed fetches: the numbers are shown, but marked as old

function jst(d: Date, withDay: boolean): string {
  const time = d.toLocaleTimeString('en-GB', { timeZone: 'Asia/Tokyo', hour: '2-digit', minute: '2-digit' });
  if (!withDay) return time;
  return `${d.toLocaleDateString('en-GB', { timeZone: 'Asia/Tokyo', weekday: 'short', day: 'numeric', month: 'short' })} ${time}`;
}

const sameJstDay = (a: Date, b: Date) =>
  a.toLocaleDateString('en-CA', { timeZone: 'Asia/Tokyo' }) === b.toLocaleDateString('en-CA', { timeZone: 'Asia/Tokyo' });

/** "4 min ago", "2 h ago", or the time itself when it is older than a day. */
export function ago(then: Date, now: Date): string {
  const m = Math.max(0, Math.round((now.getTime() - then.getTime()) / 60_000));
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  if (m < 24 * 60) return `${Math.floor(m / 60)} h ago`;
  return jst(then, true);
}

function bar(label: string, b: UsageBar | null | undefined, now: Date): BarView | null {
  if (!b || typeof b.pct !== 'number') return null;
  const r = b.resetsAt ? new Date(b.resetsAt) : null;
  const ok = r && !Number.isNaN(r.getTime());
  return {
    label,
    pct: Math.round(b.pct),
    width: Math.min(100, Math.max(0, b.pct)),
    level: b.pct >= 90 ? 'high' : b.pct >= 75 ? 'warn' : 'ok',
    resets: ok ? `Resets ${jst(r, !sameJstDay(r, now))} JST` : '',
  };
}

export function usageView(d: UsageDoc | null, now: Date): UsageView | null {
  if (!d) return null;
  const bars = [bar('5 hour session', d.fiveHour, now), bar('Weekly', d.sevenDay, now)].filter((x): x is BarView => x !== null);
  const at = d.asOf ? new Date(d.asOf) : null;
  const atOk = at && !Number.isNaN(at.getTime());
  return {
    bars,
    asOf: atOk ? `As of ${jst(at, !sameJstDay(at, now))} JST, ${ago(at, now)}` : 'Not read yet',
    stale: !atOk || now.getTime() - at.getTime() > STALE_MS,
    error: d.error ?? null,
  };
}

export function watchClaudeUsage(uid: string, on: (d: UsageDoc | null) => void): () => void {
  return onSnapshot(doc(db, 'users', uid, 'meta', 'claudeUsage'), (s) => on(s.exists() ? (s.data() as UsageDoc) : null), () => {});   // an error keeps the last numbers on screen
}
