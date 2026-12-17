import type { Draft } from './types';

/** When the draft last got new text from Nexo: written, or revised. A draft with no stamp sorts last. */
function freshness(d: Draft): number {
  const t = [d.ts, d.revisedAt].map((s) => Date.parse(s ?? '')).filter((n) => !Number.isNaN(n));
  return t.length ? Math.max(...t) : -Infinity;
}

/** Waiting drafts, newest first, so the reply he most likely came for is at the top. Stable for ties. */
export function newestFirst(drafts: Draft[]): Draft[] {
  return drafts.map((d, i) => ({ d, i, f: freshness(d) })).sort((a, b) => (b.f - a.f) || (a.i - b.i)).map((x) => x.d);
}
