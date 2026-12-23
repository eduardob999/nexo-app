import { mealsAtHome, type Presence } from './home';
import type { Interval, LogEvent, Member, Names, PlannedItem, Settings } from './model';
import { dayKey, dayStart, DAY, JST, weekday } from './time';

/**
 * Cooked food counted in portions, and whether the next three days have something ready. One portion is one person for one meal.
 * Pure: no Firebase. Plan: PM/projects/kaji-menus.md, phase 1.
 */

export type Place = 'fridge' | 'freezer' | 'shelf';

export interface Dish {
  id: string;
  names: Names;
  /** Mostly kept frozen, fully or in part. */
  frozen?: boolean;
  /** A pantry meal (instant noodles, granola): counted on the emergency shelf, not as cooked food. */
  pantry?: boolean;
  fridge: number;
  freezer: number;
  shelf: number;
}

/** households/{hid}/settings/food-<id>, kind 'kaji-food'. Only what differs from the starting list is stored. */
export interface FoodDoc {
  id: string;
  kind: 'kaji-food';
  dishId?: string;
  names?: Names;
  frozen?: boolean;
  pantry?: boolean;
  fridge?: number;
  freezer?: number;
  shelf?: number;
  removed?: boolean;
  /** On `food-config` only: freezer portions to keep in reserve. */
  reserve?: number;
}

export const DEFAULT_RESERVE = 4;

const d = (id: string, es: string, en: string, ja: string, extra: Partial<Dish> = {}): Dish => ({ id, names: { es, en, ja }, fridge: 0, freezer: 0, shelf: 0, ...extra });

/** The dishes they named on 2026-12-23. */
export const STARTING_DISHES: Dish[] = [
  d('pancakes', 'Panquecas', 'Pancakes', 'パンケーキ'),
  d('arepas', 'Arepas', 'Arepas', 'アレパ'),
  d('toast', 'Sándwich de pan tostado', 'Toast sandwich (bread frozen)', 'トーストサンド', { frozen: true }),
  d('chicken-rice', 'Arroz con pollo y ensalada', 'Chicken rice and salad (chicken frozen)', '鶏肉ご飯とサラダ', { frozen: true }),
  d('meat-rice', 'Arroz con carne y ensalada', 'Meat rice and salad (meat frozen)', '肉ご飯とサラダ', { frozen: true }),
  d('chicken-soup', 'Sopa de pollo', 'Chicken soup', 'チキンスープ', { frozen: true }),
  d('hot-dogs', 'Perros calientes', 'Hot dogs (frozen ingredients)', 'ホットドッグ', { frozen: true }),
  d('pizza', 'Pizza', 'Pizza', 'ピザ', { frozen: true }),
  d('burgers', 'Hamburguesas', 'Burgers', 'ハンバーガー', { frozen: true }),
  d('meatballs', 'Espagueti con albóndigas', 'Spaghetti with meatballs', 'ミートボールスパゲッティ', { frozen: true }),
  d('ramen', 'Ramen instantáneo con huevo', 'Instant ramen with eggs', '卵入りインスタントラーメン', { pantry: true }),
  d('yakisoba', 'Yakisoba instantáneo con huevo', 'Instant yakisoba with eggs', '卵入りインスタント焼きそば', { pantry: true }),
  d('granola', 'Granola con Oikos', 'Granola with Oikos', 'グラノーラとオイコス', { pantry: true }),
];

const count = (n: number | undefined) => (typeof n === 'number' && n > 0 ? Math.floor(n) : 0);

/** The starting list with what is stored laid over it, then the dishes they added. Removed ones are left out. */
export function dishesOf(docs: FoodDoc[]): Dish[] {
  const stored = new Map(docs.filter((x) => x.dishId).map((x) => [x.dishId as string, x]));
  const merge = (base: Dish, s: FoodDoc | undefined): Dish => (!s ? base : {
    id: base.id, names: s.names ?? base.names,
    frozen: s.frozen ?? base.frozen ?? false, pantry: s.pantry ?? base.pantry ?? false,
    fridge: count(s.fridge), freezer: count(s.freezer), shelf: count(s.shelf),
  });
  const seeded = new Set(STARTING_DISHES.map((x) => x.id));
  const added = [...stored.values()].filter((s) => !seeded.has(s.dishId as string) && s.names && !s.removed)
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((s) => merge(d(s.dishId as string, '', '', ''), s));
  return [...STARTING_DISHES.filter((x) => !stored.get(x.id)?.removed).map((x) => merge(x, stored.get(x.id))), ...added];
}

export function reserveOf(docs: FoodDoc[]): number {
  const r = docs.find((x) => x.id === 'food-config')?.reserve;
  return typeof r === 'number' && r >= 0 ? Math.floor(r) : DEFAULT_RESERVE;
}

export function totals(dishes: Dish[]): { fridge: number; freezer: number; shelf: number } {
  return dishes.reduce((a, x) => (x.pantry
    ? { ...a, shelf: a.shelf + x.shelf }
    : { ...a, fridge: a.fridge + x.fridge, freezer: a.freezer + x.freezer }), { fridge: 0, freezer: 0, shelf: 0 });
}

export interface Slot {
  /** 0 today, 1 tomorrow, 2 the day after. */
  day: number;
  date: number;
  meal: 'lunch' | 'dinner';
  /** Who eats it at home. */
  home: string[];
  /** Who takes it in a box: out at lunch on a weekday. */
  bento: string[];
  need: number;
  fridge: number;
  freezer: number;
  /** Portions covered by cooking: dinner planned or cooked that day, or bento boxes already packed the evening before. */
  cooking: number;
  missing: number;
}

export interface CoverageInput {
  now: number;
  members: Pick<Member, 'uid'>[];
  busy: Record<string, Interval[]>;
  presence?: Record<string, Presence>;
  settings: Pick<Settings, 'meals'>;
  plan: PlannedItem[];
  log: LogEvent[];
  dishes: Dish[];
  days?: number;
  tz?: number;
}

/**
 * Every lunch and dinner still ahead in the next three days, in order, each taking portions from the fridge first and then the
 * freezer. Breakfast is left out: it works already. A planned dinner chore counts, because dinner is cooked fresh; a planned bento
 * chore does not, because lunch is the meal that fails, so only boxes actually packed (or counted portions) cover it.
 */
export function coverage(x: CoverageInput): Slot[] {
  const tz = x.tz ?? JST;
  let fridge = totals(x.dishes).fridge, freezer = totals(x.dishes).freezer;
  const today = dayStart(x.now, tz);
  const did = (taskId: string, date: number) => x.log.some((e) => e.kind === 'done' && e.taskId === taskId && dayKey(e.start ?? e.at, tz) === dayKey(date, tz));
  const out: Slot[] = [];
  for (let day = 0; day < (x.days ?? 3); day++) {
    const date = today + day * DAY;
    const meals = mealsAtHome(date, x.members, x.busy, x.presence, x.settings, tz);
    const wd = weekday(date + DAY / 2, tz);
    for (const [index, meal] of [[1, 'lunch'], [2, 'dinner']] as const) {
      const m = meals[index];
      if (!m || m.to <= x.now) continue;
      const bento = meal === 'lunch' && wd >= 1 && wd <= 5 ? x.members.map((p) => p.uid).filter((u) => !m.home.includes(u)) : [];
      const need = m.home.length + bento.length;
      let left = need, cooking = 0;
      if (meal === 'dinner') {
        if (x.plan.some((i) => i.taskId === 'cena' && dayKey(i.start, tz) === dayKey(date, tz)) || did('cena', date)) cooking = left;
      } else if (bento.length && did('bento', date - DAY)) cooking = bento.length;
      left -= cooking;
      const f = Math.min(left, fridge); fridge -= f; left -= f;
      const z = Math.min(left, freezer); freezer -= z; left -= z;
      out.push({ day, date, meal, home: m.home, bento, need, fridge: f, freezer: z, cooking, missing: left });
    }
  }
  return out;
}

/** The gaps worth saying now: today's, and tomorrow's from 17:00, the evening before. The strip shows the rest. */
export function gapsNow(slots: Slot[], now: number, tz = JST): Slot[] {
  const evening = now - dayStart(now, tz) >= 17 * 3_600_000;
  return slots.filter((s) => s.missing > 0 && (s.day === 0 || (s.day === 1 && evening)));
}
