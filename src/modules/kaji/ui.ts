import type { Estimate, Interval, LogEvent, Member, PlannedItem, Settings, TaskType } from './model';
import type { HouseholdDoc } from './store';
import type { Unplaced } from './planner';

export interface KajiData {
  hid: string;
  me: string;
  house: HouseholdDoc;
  members: Member[];
  tasks: TaskType[];
  log: LogEvent[];
  survey: Record<string, Record<string, number>>;
  settings: Settings;
  away: Record<string, number>;
  /** The last Go out / Back home press per person (home.ts). */
  presence: Record<string, import('./home').Presence>;
  busy: Record<string, Interval[]>;
  plan: PlannedItem[];
  unplaced: Unplaced[];
  /** The week is still being worked out after opening, so an empty `plan` says nothing about his chores. */
  planning?: boolean;
  estimates: Record<string, Estimate>;
  now: number;
  /** Food documents (food.ts); absent until they have been read, so nothing reads as an empty kitchen. */
  food?: import('./food').FoodDoc[];
  /** Preview only: invented shared timers, kept in memory and never written. */
  timers?: import('./sharedtimer').TimerDoc[];
}

export interface Ratings { effort?: number | undefined; dislike?: number | undefined; enjoyment?: number | undefined; note?: string; minutes?: number }

/** What the screens can do. The live module wires these to Firestore; the preview wires them to nothing. */
export interface KajiActions {
  /** `with`: chores done in the same go (a wash that carried the sink), each logged as done by the same person with its share of the minutes.
   * `run`: the shared timer this finishes. Its end is written with the entry, and the entry's id comes from it, so it is logged once. */
  logDone: (taskId: string, minutes: number, ratings: Ratings, opts?: { start?: number; /** When it was done, if not now. */ at?: number; planned?: boolean; custom?: string; with?: { taskId: string; minutes: number }[]; run?: { id: string; at: number; end: import('./sharedtimer').RunPatch } }) => Promise<void>;
  /** Fill in or change the ratings and the comment of something already logged (the person's own entry only). */
  rate: (eventId: string, ratings: Ratings) => Promise<void>;
  /** Delete one of the person's own log records; `restoreLog` writes the same one again. */
  undo: (eventId: string) => Promise<void>;
  restoreLog: (event: LogEvent) => Promise<void>;
  notToday: (item: PlannedItem) => Promise<void>;
  /** Move one planned chore to a new time (pinned there) and log it with the optional reason. */
  reschedule: (item: PlannedItem, start: number, reason: import('./model').Reason | null, note: string, toUid?: string) => Promise<void>;
  /** Take a planned chore off the plan for good, with a required reason, and log it. */
  dismiss: (item: PlannedItem, reason: import('./model').Reason, note: string) => Promise<void>;
  move: (item: PlannedItem, uid: string, start: number) => Promise<void>;
  saveTask: (task: TaskType, before?: TaskType) => Promise<void>;
  saveSettings: (s: Settings) => Promise<void>;
  saveSurvey: (answers: Record<string, number>) => Promise<void>;
  setAway: (until: number | null) => Promise<void>;
  /** Go out (true) or Back home (false), for this person. */
  setPresence: (uid: string, out: boolean) => Promise<void>;
  invite: (email: string) => Promise<void>;
  /** One portion more or less of a dish; `current` is the stored number. */
  foodAdjust: (dishId: string, place: import('./food').Place, delta: number, current: number) => Promise<void>;
  foodSave: (dishId: string, patch: Partial<import('./food').FoodDoc>) => Promise<void>;
  foodReserve: (reserve: number) => Promise<void>;
  ask: (kind: import('./asks').AskKind, text: string, when: number | null) => Promise<boolean | void>;
}
