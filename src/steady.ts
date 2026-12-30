import { createElement, memo, useEffect, useRef, useState, type ComponentType } from 'react';

type Fn = (...a: unknown[]) => unknown;
const isActions = (v: unknown): v is Record<string, Fn> =>
  typeof v === 'object' && v !== null && Object.getPrototypeOf(v) === Object.prototype && Object.keys(v).length > 0 && Object.values(v).every((x) => typeof x === 'function' || x === undefined);

/**
 * The same component, drawn again only when what it shows has changed. Its callbacks, and objects of callbacks, are made
 * anew at every render of the parent; here each keeps one identity and calls the newest one. So nothing it shows may
 * depend on what a callback returns while drawing.
 */
export function steady<P extends object>(C: ComponentType<P>): ComponentType<P> {
  const Same = memo(C) as unknown as ComponentType<P>;
  function Steady(props: P) {
    const latest = useRef(props as Record<string, unknown>);
    latest.current = props as Record<string, unknown>;
    const kept = useRef<Record<string, unknown>>({});
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(props)) {
      if (typeof v === 'function') out[k] = kept.current[k] ??= (...a: unknown[]) => (latest.current[k] as Fn)(...a);
      else if (isActions(v)) {
        // One set per list of names, so an action that appears or goes is seen.
        const id = `${k}:${Object.keys(v).filter((n) => v[n]).join()}`;
        out[k] = kept.current[id] ??= Object.fromEntries(Object.keys(v).filter((n) => v[n]).map((n) => [n, (...a: unknown[]) => (latest.current[k] as Record<string, Fn>)[n]?.(...a)]));
      } else out[k] = v;
    }
    return createElement(Same, out as P);
  }
  Steady.displayName = `Steady(${C.displayName ?? C.name})`;
  return Steady;
}

const texts = new WeakMap<object, string>();
const textOf = (x: object): string => { let t = texts.get(x); if (t === undefined) { t = JSON.stringify(x); texts.set(x, t); } return t; };

/**
 * A listener answers with new objects every time, also for what did not change. The ones that say the same stay the very
 * same object, and an unchanged list stays the same list, so only the row that changed is drawn again.
 */
export function keepSame<T extends { id: string }>(old: T[], next: T[]): T[] {
  const byId = new Map(old.map((x) => [x.id, x]));
  let same = old.length === next.length;
  const out = next.map((n, i) => {
    const o = byId.get(n.id);
    const r = o && textOf(o) === textOf(n) ? o : n;
    if (old[i] !== r) same = false;
    return r;
  });
  return same ? old : out;
}

const minuteNow = () => Math.floor(Date.now() / 60_000);
/** The current minute. Changes as the clock does, and at once when the app comes back to the screen. */
export function useMinute(): number {
  const [minute, setMinute] = useState(minuteNow);
  useEffect(() => {
    let t = 0;
    const next = () => { setMinute(minuteNow()); window.clearTimeout(t); t = window.setTimeout(next, 60_020 - (Date.now() % 60_000)); };
    const back = () => { if (document.visibilityState === 'visible') next(); };
    next();
    document.addEventListener('visibilitychange', back);
    return () => { window.clearTimeout(t); document.removeEventListener('visibilitychange', back); };
  }, []);
  return minute;
}
