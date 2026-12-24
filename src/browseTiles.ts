import type { IconName } from './find/icons';
import type { EcoDocs } from './eco/useEco';
import { courseLine, ecoLine, ecoView } from './eco/useEco';
import { isTrip } from './trips';
import type { Card } from './types';
import { dueText, onTodayBoard } from './urgency';

export type TileGroup = 'work' | 'home' | 'study' | 'records';
export const TILE_GROUPS: { id: TileGroup; label: string }[] = [
  { id: 'work', label: 'Work' }, { id: 'study', label: 'Study' }, { id: 'home', label: 'Home' }, { id: 'records', label: 'Records' },
];

const STUDY_TILES = ['kanjiba', 'jlpt', 'guitar', 'gre'] as const;
type StudyTile = (typeof STUDY_TILES)[number] | 'course';

export interface Tile {
  id: string; group: TileGroup; label: string; hint: string; href: string; icon: IconName;
  /** A number worth seeing before opening it. Left out when it is zero. */
  count?: number | undefined;
  /** What the number counts, for the screen reader. */
  unit?: string;
  /** A Study app: its own colour. */
  app?: StudyTile;
  /** Numbers older than two days are shown muted. */
  stale?: boolean;
}

export interface TileData {
  cards: readonly Card[]; memos: number; docs: EcoDocs; now: number;
  /** Registry modules that live inside Nexo and have no tile written here. */
  extra: { id: string; name: string; hint: string; route: string }[];
  /** Registry apps with their own address, for those with no summary yet. */
  apps: { id: string; name: string; hint: string; app: string; href: string }[];
  /** Changes to the apps he has not seen yet. */
  fresh?: number;
}

const next = (cards: readonly Card[], now: Date): Card | undefined => cards.filter((c) => c.due).sort((a, b) => Date.parse(a.due as string) - Date.parse(b.due as string)).find((c) => Date.parse(c.due as string) > now.getTime() - 86_400_000);

/** Every tile with its live count, from what the app already holds in memory: no read is made for this screen. */
export function browseTiles({ cards, memos, docs, now, extra, apps, fresh = 0 }: TileData): Tile[] {
  const at = new Date(now);
  const open = cards.filter((c) => c.status !== 'done');
  const nexo = open.filter((c) => c.for === 'nexo').length;
  const work = open.filter((c) => c.type === 'ASSIGNMENT' && onTodayBoard(c, at));
  const due = next(work, at);
  const trips = open.filter(isTrip);
  const trip = next(trips, at);
  const t = (group: TileGroup, id: string, label: string, hint: string, href: string, icon: IconName, more: Partial<Tile> = {}): Tile => ({ group, id, label, hint, href, icon, ...more });
  const study: Tile[] = apps.filter((a) => a.app !== 'portfolio').flatMap((a): Tile[] => {
    const app = STUDY_TILES.find((x) => x === a.app);
    const d = app && docs[app];
    if (app && d) { const v = ecoView(d, now); return [t('study', a.id, v.name, ecoLine(v), v.href, 'book', { count: v.due, unit: 'due', app, stale: v.stale })]; }
    return a.href ? [t('study', a.id, a.name, a.hint, a.href, 'book', app ? { app } : {})] : [];
  });
  return [
    t('work', 'nexo', 'Nexo', nexo ? 'Cards with it now' : 'Nothing with it', '#/nexo', 'nexo', { count: nexo, unit: nexo === 1 ? 'card' : 'cards' }),
    t('work', 'homework', 'Fude', due ? `Next: ${dueText(due, at)}` : 'Homework and reports', '#/homework', 'pen', { count: work.length, unit: 'open' }),
    t('work', 'chat', 'Live chat', 'Talk to Nexo now', '#/chat', 'chat'),
    t('work', 'web', 'Web', 'Ask and browse', '#/web', 'globe'),
    t('work', 'plans', 'Plans', 'Big things, step by step', '#/plans', 'steps'),
    t('study', 'study', 'Study', 'Plan, streak and weak spots', '#/study', 'chart'),
    ...study,
    ...extra.map((m) => {
      // The course sends a summary like the other study apps; its tile shows the next lesson and the questions due.
      const d = m.id === 'course' ? docs.course : undefined;
      return t('study', m.id, m.name, d ? courseLine(d, now) : m.hint, `#/${m.route}`, 'book', { ...(m.id === 'course' ? { app: 'course' as const } : {}), ...(d ? { count: ecoView(d, now).due, unit: 'due' } : {}) });
    }),
    t('home', 'kaji/lists', 'Lists', 'Shopping and packing', '#/kaji/lists', 'today'),
    t('home', 'kaji/money', 'Money', 'Receipts and allocations', '#/kaji/money', 'coin'),
    t('home', 'kaji/chores', 'Chores', 'Whose turn it is', '#/kaji/chores', 'home'),
    t('home', 'kaji/food', 'Food', 'Meals and the fridge', '#/kaji/food', 'food'),
    t('records', 'sleep', 'Sleep', '', '#/sleep', 'moon'),
    t('records', 'notes', 'Notes', '', '#/notes', 'note', { count: memos, unit: memos === 1 ? 'note' : 'notes' }),
    t('records', 'trips', 'Trips', trip ? dueText(trip, at) : '', '#/trips', 'trip', { count: trips.length, unit: 'ahead' }),
    t('records', 'shelf', 'Shelf', '', '#/shelf', 'shelf'),
    t('records', 'new', 'News', '', '#/new', 'bell', { count: fresh, unit: 'not seen' }),
    ...apps.filter((a) => a.app === 'portfolio' && a.href).map((a) => t('records', a.id, a.name, '', a.href, 'globe')),
  ];
}

export type Uses = Record<string, number>;

/** One more use. Everything halves when the busiest reaches 40, so a habit that ends sinks again. Pure. */
export function addUse(u: Uses, id: string): Uses {
  const n = { ...u, [id]: (u[id] ?? 0) + 1 };
  return (n[id] as number) >= 40 ? Object.fromEntries(Object.entries(n).map(([k, v]) => [k, Math.floor(v / 2)] as const).filter(([, v]) => v > 0)) : n;
}

/** Most used first inside a group; equal ones keep the order written above, so nothing moves on a first visit. */
export function tilesOf(tiles: readonly Tile[], group: TileGroup, uses: Uses): Tile[] {
  return tiles.filter((x) => x.group === group).map((x, i) => ({ x, i })).sort((a, b) => (uses[b.x.id] ?? 0) - (uses[a.x.id] ?? 0) || a.i - b.i).map((e) => e.x);
}

const KEY = (uid: string) => `nexo-uses:${uid}`;
export function loadUses(uid: string): Uses {
  try {
    const v: unknown = JSON.parse(window.localStorage.getItem(KEY(uid)) ?? '{}');
    return v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter((e): e is [string, number] => typeof e[1] === 'number')) : {};
  } catch { return {}; }
}
export function noteUse(uid: string, id: string): void {
  try { window.localStorage.setItem(KEY(uid), JSON.stringify(addUse(loadUses(uid), id))); } catch { /* storage blocked */ }
}
