import type { Memo } from './types';

/** "research, Japan #reading" into up to three clean tags. */
export function parseTags(raw: string): string[] {
  const out: string[] = [];
  for (const t of raw.split(/[\s,]+/)) {
    const c = t.trim().toLowerCase().replace(/^#/, '');
    if (c && !out.includes(c)) out.push(c);
  }
  return out.slice(0, 3);
}

/** A note as he types it: "#words" become its tags, and the ones at the end are taken out of the text. */
export function splitNote(raw: string): { text: string; tags: string[] } {
  const tags = parseTags((raw.match(/(?:^|\s)#[^\s#,.;:!?。、]+/g) ?? []).join(' '));
  const text = raw.replace(/(?:(?:^|\s+)#[^\s#,.;:!?。、]+)+\s*$/, '').trim();
  return { text: text || raw.trim(), tags };
}

/** Newest first, narrowed to a tag and to the words searched for. */
export function pickMemos(memos: readonly Memo[], tag: string, query: string): Memo[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return memos
    .filter((m) => (!tag || m.tags.includes(tag)) && words.every((w) => m.text.toLowerCase().includes(w) || m.tags.some((t) => t.includes(w.replace(/^#/, '')))))
    .sort((a, b) => b.ts.localeCompare(a.ts));
}

/** Every tag with how many notes carry it, the most used first. */
export function tagCounts(memos: readonly Memo[]): { tag: string; n: number }[] {
  const by = new Map<string, number>();
  for (const m of memos) for (const t of m.tags) by.set(t, (by.get(t) ?? 0) + 1);
  return [...by].map(([tag, n]) => ({ tag, n })).sort((a, b) => b.n - a.n || a.tag.localeCompare(b.tag));
}
