import type { FudeDoc } from './documents';
import type { HomeworkSet } from './model';

/**
 * Records as the screens expect them. A write that reaches a report or a homework set after it was deleted leaves a record
 * with only the written fields, and one of those took the whole Fude list down ("undefined is not an object", 25 Dec 2026).
 * What is missing becomes empty; a remnant with nothing of his in it is left out.
 */
const str = (x: unknown): string => (typeof x === 'string' ? x : '');
const EPOCH = '1970-01-01T00:00:00.000Z';
type Raw = Record<string, unknown>;

function times(r: Raw): { createdAt: string; updatedAt: string } {
  const c = str(r.createdAt), u = str(r.updatedAt);
  return { createdAt: c || u || EPOCH, updatedAt: u || c || EPOCH };
}

export function normDoc(id: string, r: Raw): FudeDoc | null {
  if (!str(r.title) && !str(r.text)) return null;
  const { due, ...rest } = r;
  return { ...(rest as Partial<FudeDoc>), ...(str(due) ? { due: str(due) } : {}), id, title: str(r.title) || 'Untitled', profile: str(r.profile), text: str(r.text), ...times(r) };
}

export function normSet(id: string, r: Raw): HomeworkSet | null {
  const items = r.items && typeof r.items === 'object' ? r.items as HomeworkSet['items'] : {};
  const photos = Array.isArray(r.photos) ? r.photos as HomeworkSet['photos'] : [];
  if (!str(r.title) && !photos.length && !Object.keys(items).length) return null;
  const { due, ...rest } = r;
  return { ...(rest as Partial<HomeworkSet>), ...(str(due) ? { due: str(due) } : {}), id, title: str(r.title) || 'Homework', items, photos, ...times(r) };
}

/** Every record of a query, whole. */
export function whole<T>(docs: readonly { id: string; data: () => unknown }[], norm: (id: string, r: Raw) => T | null): T[] {
  return docs.flatMap((d) => norm(d.id, (d.data() ?? {}) as Raw) ?? []);
}
