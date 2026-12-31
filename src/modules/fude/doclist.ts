import type { FudeDoc } from './documents';

/**
 * The list of documents without the documents. The PC keeps `users/{uid}/meta/fudeIndex`, one row a document, and rewrites it some
 * seconds after a change (fude_index.py). What this phone knows better than that list goes over it: documents changed since the list
 * was written, and those he has just had open.
 */
export interface Row {
  id: string; title: string; updatedAt: string; due?: string; cardId?: string; deleted?: boolean; submittedAt?: string; mode?: string;
  words?: number; chars?: number; step?: number; composer?: { stage?: string; done?: number; total?: number };
  /** How it begins, for the search. A line of the list is told from a document by `isRow`. */
  text?: string;
}
export interface DocIndex { updatedAt: string; rows: Row[] }

/** The list as stored, or null when there is none this version can read. The documents themselves are read then. */
export function readIndex(raw: unknown): DocIndex | null {
  const r = raw as { v?: unknown; updatedAt?: unknown; docs?: unknown } | undefined;
  if (!r || r.v !== 1 || typeof r.updatedAt !== 'string' || Number.isNaN(Date.parse(r.updatedAt)) || !Array.isArray(r.docs)) return null;
  const rows = (r.docs as Partial<Row>[]).filter((x): x is Row => !!x && typeof x.id === 'string' && typeof x.title === 'string' && typeof x.updatedAt === 'string');
  return { updatedAt: r.updatedAt, rows };
}

/** Documents changed after this are read whole. A little earlier than the list, because clocks differ. */
export const changedSince = (index: DocIndex): string => new Date(Date.parse(index.updatedAt) - 120_000).toISOString();

export interface Visited { doc: FudeDoc; at: number }
/** How long the PC may take to write what he did in a document into the list. */
const LAG = 90_000;

export function listed(index: DocIndex, changed: readonly FudeDoc[], visited: readonly Visited[]): (FudeDoc | Row)[] {
  const over = new Map<string, FudeDoc>();
  for (const v of visited) if (Date.parse(index.updatedAt) < v.at + LAG) over.set(v.doc.id, v.doc);
  for (const d of changed) { const o = over.get(d.id); if (!o || o.updatedAt <= d.updatedAt) over.set(d.id, d); }
  const known = new Set(index.rows.map((r) => r.id));
  return [...index.rows.map((r) => over.get(r.id) ?? r), ...[...over.values()].filter((d) => !known.has(d.id))];
}
export const isRow = (d: FudeDoc | Row): d is Row => typeof (d as Partial<FudeDoc>).profile !== 'string';
