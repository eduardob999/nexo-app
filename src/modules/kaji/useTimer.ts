import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { LogEvent } from './model';
import { applyPatch, endPatch, newRunId, othersRunning, settle, skewFrom, startPatch, toggle as toggleRun, unfinish, type OtherRun, type RunPatch, type Snap, type TimerDoc } from './sharedtimer';
import { patchTimer, watchTimers } from './timerstore';
import { loadTimer, saveTimer, type Running } from './timer';

const CLOCK = 'nexo:clock', DEVICE = 'nexo:device';
const CLOCK_EVERY = 3_600_000;

function read(key: string): string | null { try { return window.localStorage.getItem(key); } catch { return null; } }
function write(key: string, v: string): void { try { window.localStorage.setItem(key, v); } catch { /* private mode */ } }

/** `phone-k3x9` or `computer-k3x9`: kept on this device, so the document says where the last change came from. */
export function deviceName(): string {
  const known = read(DEVICE);
  if (known) return known;
  const name = `${/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) ? 'phone' : 'computer'}-${Math.random().toString(36).slice(2, 6)}`;
  write(DEVICE, name);
  return name;
}
function savedClock(): { skew: number; at: number } {
  try { const x = JSON.parse(read(CLOCK) ?? 'null') as { skew: number; at: number } | null; if (x && Number.isFinite(x.skew)) return x; } catch { /* unreadable: treat as unknown */ }
  return { skew: 0, at: 0 };
}

/** This device's copy, with a run id: a timer started by an older app version gets one here and is then shared like any other. */
function loadLocal(uid: string): Running | null {
  const r = loadTimer();
  if (!r || (r.uid && r.uid !== uid)) return null;
  if (r.run) return r;
  // the id comes from the start alone and is saved at once, so reading it twice can never make two timers of it
  const named: Running = { ...r, run: newRunId(r.start, () => 0), uid, created: r.start, legacy: true };
  saveTimer(named);
  return named;
}

export interface KajiTimer {
  running: Running | null;
  others: OtherRun[];
  /** Now, corrected for this device's clock error. */
  now: () => number;
  start: (taskId: string, itemId?: string) => void;
  toggle: () => void;
  cancel: () => void;
  /** Take the timer off this screen as finished. The caller writes the returned end together with the log entry. */
  finish: (r: Running) => { id: string; at: number; end: RunPatch };
  /** The finish was refused. Back on screen, so the chore is not lost; gone again by itself if it was finished on another device. */
  refused: (r: Running) => void;
}

/**
 * The shared running timer. One listener, only while Today is on screen; writes only on start, pause, resume, finish and cancel.
 * `preview`: invented documents kept in memory, with nothing read or written.
 */
export function useTimer(hid: string, uid: string, log: LogEvent[], preview?: TimerDoc[]): KajiTimer {
  const live = preview === undefined;
  const [local, setLocal] = useState<Running | null>(() => (live ? loadLocal(uid) : null));
  const [snap, setSnap] = useState<Snap | null>(() => (live ? null : { docs: preview, fromServer: true, settled: true }));
  const skew = useRef(savedClock().skew);
  const now = useCallback(() => Date.now() - skew.current, []);
  const device = useMemo(deviceName, []);
  const sent = useRef(new Set<string>());          // runs written by this screen, so the catch-up below never writes them twice

  useEffect(() => (live ? watchTimers(hid, setSnap) : undefined), [live, hid]);
  // The site's own Date header, at most once an hour: no Firestore read.
  useEffect(() => {
    if (!live || Date.now() - savedClock().at < CLOCK_EVERY) return;
    const t0 = Date.now();
    fetch(window.location.pathname, { method: 'HEAD', cache: 'no-store' }).then((r) => {
      const s = skewFrom(t0, Date.now(), r.headers.get('date'));
      if (s !== null) { skew.current = s; write(CLOCK, JSON.stringify({ skew: s, at: Date.now() })); }
    }).catch(() => { /* offline: the last known error stands */ });
  }, [live]);

  const settled = useMemo(() => settle(uid, local, snap, log, now()), [uid, local, snap, log, now]);
  const { running } = settled;
  const send = useCallback((patch: RunPatch) => {
    Object.keys(patch).forEach((k) => sent.current.add(k));
    if (live) void patchTimer(hid, uid, patch).catch((e: unknown) => console.warn('[timer]', e));
  }, [live, hid, uid]);
  /** On screen at once; the listener then brings the same thing from the saved copy. */
  const put = useCallback((next: Running | null, patch: RunPatch) => {
    if (live) saveTimer(next);
    setLocal(next);
    setSnap((s) => s && { ...s, settled: !live, docs: [...s.docs.filter((d) => d.uid !== uid), applyPatch(s.docs.find((d) => d.uid === uid), uid, patch)] });
  }, [live, uid]);

  // What another device did becomes this device's offline copy too.
  useEffect(() => {
    if (!live || !snap) return;
    const { upload, close } = settled;
    if (upload && !sent.current.has(upload.run as string)) send(startPatch(upload, snap.docs.find((d) => d.uid === uid), now(), device));
    const over = close.filter((id) => !sent.current.has(`${id} end`));
    if (over.length) { over.forEach((id) => sent.current.add(`${id} end`)); send(Object.assign({}, ...over.map((id) => endPatch(id, 'done', now(), device))) as RunPatch); }
    if (JSON.stringify(running) !== JSON.stringify(local)) { saveTimer(running); setLocal(running); }
  }, [live, snap, settled, running, local, send, now, device, uid]);

  return {
    running,
    others: othersRunning(uid, snap, log, now()),
    now,
    start: (taskId, itemId) => {
      const t = now();
      const r: Running = { taskId, ...(itemId ? { itemId } : {}), start: t, run: newRunId(t), uid, created: t, synced: false };
      const patch = startPatch(r, snap?.docs.find((d) => d.uid === uid), t, device);
      put(r, patch); send(patch);
    },
    toggle: () => {
      if (!running) return;
      const { next, patch } = toggleRun(running, now(), device);
      put(next, patch); send(patch);
    },
    cancel: () => {
      if (!running?.run) return;
      const patch = endPatch(running.run, 'cancelled', now(), device);
      put(null, patch); send(patch);
    },
    finish: (r) => {
      const at = now(), id = r.run as string, end = endPatch(id, 'done', at, device);
      put(null, end);
      return { id, at, end };
    },
    refused: (r) => {
      if (live && !loadTimer()) saveTimer(r);
      setLocal((x) => x ?? r);
      setSnap((s) => unfinish(s, uid, r.run as string));
    },
  };
}
