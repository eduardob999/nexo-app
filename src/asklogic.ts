/** The Ask screen's data and the small decisions it makes, kept out of the component so they can be tested. */

export interface AskSource { n: number; url: string; title?: string; site?: string }

export interface Ask {
  id: string;
  question: string;
  mode: AskMode;
  status: 'new' | 'working' | 'done' | 'error';
  ts: string;
  note?: string;
  answer?: string;
  sources?: AskSource[];
  followups?: string[];
  unsupported?: number;
  seconds?: number;
  papers?: boolean;
  error?: string;
  parent?: { id?: string; question: string; answer: string };
}

export type AskMode = 'quick' | 'pro' | 'deep';

export const MODES: { id: AskMode; label: string; hint: string }[] = [
  { id: 'quick', label: 'Quick', hint: 'one search, about a minute' },
  { id: 'pro', label: 'Pro', hint: 'a few searches, two or three minutes' },
  { id: 'deep', label: 'Deep', hint: 'many searches, up to ten minutes' },
];

export const ASK_SUGGESTIONS = [
  'What do I need to renew my residence card?',
  'Compare the cheapest phone plans for a student in Kyoto',
  'What is the deadline for the next MEXT scholarship report?',
];

/** Newest first, so the latest search is the one on screen. */
export function sortAsks(list: Ask[]): Ask[] {
  return [...list].sort((a, b) => String(b.ts).localeCompare(String(a.ts)));
}

export function isRunning(a: Ask | undefined): boolean {
  return a?.status === 'new' || a?.status === 'working';
}

/** What to show while it works: the engine's own note, or a first line before one arrives. */
export function waitingNote(a: Ask | undefined): string {
  if (!a) return '';
  if (a.status === 'new') return 'Queued';
  return a.note ?? 'Starting';
}

/** The answer split into the part to read and the "not confirmed" warning, which is shown apart. */
export function splitAnswer(answer: string): { body: string; warning: string } {
  const at = answer.indexOf('Not confirmed by the sources cited');
  if (at < 0) return { body: answer, warning: '' };
  return { body: answer.slice(0, at).trim(), warning: answer.slice(at).trim() };
}

/** Citation markers become links to the matching source, so [2] can be tapped. */
export function citationParts(text: string): ({ text: string } | { cite: number })[] {
  const out: ({ text: string } | { cite: number })[] = [];
  let at = 0;
  for (const m of text.matchAll(/\[(\d+)\]/g)) {
    const i = m.index ?? 0;
    if (i > at) out.push({ text: text.slice(at, i) });
    out.push({ cite: Number(m[1]) });
    at = i + m[0].length;
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}

/** One line of plain text for sharing: the answer, then the sources it used. */
export function exportText(a: Ask): string {
  const lines = [a.question, '', a.answer ?? ''];
  if (a.sources?.length) {
    lines.push('', 'Sources:');
    for (const s of a.sources) lines.push(`[${s.n}] ${s.title || s.site || s.url}: ${s.url}`);
  }
  return lines.join('\n');
}

export function tookText(seconds?: number): string {
  if (!seconds) return '';
  return seconds < 90 ? `${seconds}s` : `${Math.round(seconds / 60)} min`;
}
