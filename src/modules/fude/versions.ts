/**
 * Earlier versions of a document, kept by themselves. Pure: the clock and the writing are passed in.
 * A copy is kept of what was there before he starts, every ten minutes while he writes, before a large part is replaced, when he
 * leaves, and when another device's text takes the place of what was written here. The same text is only ever kept once.
 */
export type VersionKind = 'text' | 'ja';
export interface Version { id: string; kind: VersionKind; text: string; at: string }

const EVERY = 10 * 60_000;
/** Part of the text that has to appear or go at once for the one before to be kept, and the length from which that counts. */
const LARGE = 0.25;
const LONG = 200;

/** The same words always give the same id, so keeping them twice writes one document. */
export function versionId(kind: VersionKind, text: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return `${kind}-${(b >>> 0).toString(36)}${(a >>> 0).toString(36)}`;
}

interface State {
  /** What is stored, as far as this device knows, and when it was written. */
  text: string;
  at: string;
  /** When a copy was last kept while he writes here; 0 before he starts. */
  kept: number;
  /** Written here since the last copy. */
  dirty: boolean;
  /** What this device wrote, to tell its own words coming back from another device's. */
  own: Set<string>;
}

export class Keeper {
  private readonly all = new Map<string, State>();
  constructor(private readonly put: (doc: string, v: Version) => void) {}

  private keep(key: string, kind: VersionKind, text: string, at: string): void {
    if (text.trim()) this.put(key.slice(kind.length + 1), { id: versionId(kind, text), kind, text, at });
  }

  /** The stored text as it arrives. */
  stored(doc: string, kind: VersionKind, text: string, at: string): void {
    const key = `${kind}:${doc}`;
    const s = this.all.get(key);
    if (!s) { this.all.set(key, { text, at, kept: 0, dirty: false, own: new Set() }); return; }
    if (s.text === text || s.own.has(versionId(kind, text))) return;
    if (s.dirty) this.keep(key, kind, s.text, s.at);
    this.all.set(key, { text, at, kept: 0, dirty: false, own: new Set() });
  }

  /** Call before writing `next` over what is stored. `always` is for a button that replaces everything. */
  writing(doc: string, kind: VersionKind, next: string, now: Date, always = false): void {
    const key = `${kind}:${doc}`;
    const s = this.all.get(key) ?? { text: '', at: now.toISOString(), kept: 0, dirty: false, own: new Set<string>() };
    if (next === s.text) return;
    const large = s.text.length > LONG && Math.abs(next.length - s.text.length) > s.text.length * LARGE;
    if (always || large || now.getTime() - s.kept >= EVERY) { this.keep(key, kind, s.text, s.at); s.kept = now.getTime(); }
    s.text = next;
    s.at = now.toISOString();
    s.dirty = true;
    s.own.add(versionId(kind, next));
    this.all.set(key, s);
  }

  /** He leaves the page: what he wrote is kept as it stands. */
  leave(): void {
    for (const [key, s] of this.all) if (s.dirty) { this.keep(key, key.startsWith('ja:') ? 'ja' : 'text', s.text, s.at); s.dirty = false; }
  }
}

/** Newest first, without the one that is the text now. */
export const listVersions = (all: readonly Version[], text: string, ja: string): Version[] =>
  all.filter((v) => v.text !== (v.kind === 'ja' ? ja : text)).sort((a, b) => b.at.localeCompare(a.at));

/** The words that tell it apart: from where it stops being the text now, or its start when that is near. */
export function versionLine(v: string, now: string): string {
  let i = 0;
  while (i < v.length && v[i] === now[i]) i++;
  if (i >= v.trimEnd().length) i = Math.max(0, v.trimEnd().length - 40);   // the text now only adds to it: show how it ends
  while (i > 0 && !/[\s。、]/.test(v[i - 1] as string)) i--;
  return (i > 24 ? '… ' : '') + v.slice(i > 24 ? i : 0).trim().slice(0, 90);
}

export const versionSize = (v: Pick<Version, 'kind' | 'text'>): string => {
  const n = v.kind === 'ja' || /[\u3040-\u30ff]/.test(v.text) ? [...v.text.replace(/\s/g, '')].length : 0;
  const w = v.text.trim().split(/\s+/).length;
  return n ? `${n} characters` : `${w} word${w === 1 ? '' : 's'}`;
};
