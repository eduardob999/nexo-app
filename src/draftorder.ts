import type { Draft } from './types';

/** When the draft last got new text from Nexo: written, or revised. A draft with no stamp sorts last. */
function freshness(d: Draft): number {
  const t = [d.ts, d.revisedAt].map((s) => Date.parse(s ?? '')).filter((n) => !Number.isNaN(n));
  return t.length ? Math.max(...t) : -Infinity;
}

/** What a draft is called where it has no subject: its topic, else who it goes to. Never its id. */
export function draftName(d: Pick<Draft, 'subject' | 'topic' | 'to' | 'contact'>): string {
  const to = d.to?.find((x) => x.trim())?.trim() || d.contact?.trim();
  return d.subject?.trim() || d.topic?.trim() || (to ? `Mail to ${to}` : 'Mail with no subject');
}

/** Waiting drafts, newest first, so the reply he most likely came for is at the top. Stable for ties. */
export function newestFirst(drafts: Draft[]): Draft[] {
  return drafts.map((d, i) => ({ d, i, f: freshness(d) })).sort((a, b) => (b.f - a.f) || (a.i - b.i)).map((x) => x.d);
}
