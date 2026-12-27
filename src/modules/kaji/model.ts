/**
 * Kaji (家事): the household chores of two people, split by felt burden rather than by minutes. Pure types, no Firebase.
 * Unit of work: the tama (玉, an abacus bead), about ten minutes of ordinary effort.
 */
export type Lang = 'en' | 'es' | 'ja';
export type Category = 'kitchen' | 'floors' | 'rooms' | 'bathroom' | 'laundry' | 'bed' | 'shopping' | 'trash' | 'tidy' | 'errands';
export type Names = Record<Lang, string>;

/** `times` occurrences every `perDays` days. `adhoc`: never planned, only logged. */
export interface Freq {
  times: number;
  perDays: number;
  weekdaysOnly?: boolean;
  adhoc?: boolean;
  /** Preferred weekdays, 0 = Sunday. A preference, not a rule. */
  days?: number[];
}

export interface TaskType {
  id: string;
  names: Names;
  icon: string;
  category: Category;
  freq: Freq;
  /** fixed: a window of the day, never timed. measured: timed until the estimate is stable. */
  mode: 'fixed' | 'measured';
  /** Minutes the first week assumes (a prior), or the planned length of a fixed chore. */
  priorMinutes: number;
  /** HH:MM to HH:MM. A fixed chore sits inside it; a measured one may have a preferred one. */
  window?: { from: string; to: string };
  /** One window per occurrence of a day, when `freq.times` > 1 (dishes: after breakfast, lunch and dinner). Replaces `window` when its length equals `times`. */
  windows?: { from: string; to: string }[];
  /** Done after another chore: starts `delayMin` minutes after that one ends. */
  after?: { taskId: string; delayMin: number };
  /**
   * Meals this chore follows (0 breakfast, 1 lunch, 2 dinner): an occurrence is planned only when that meal is eaten at home by someone.
   * With `windows`, occurrence k follows meal `meals[k]`. His request, 2026-11-21: "we eat 3 times a day", no wash for a meal eaten out.
   */
  meals?: number[];
  /**
   * Planned the morning after a day on which this other chore happened, inside `window`, never the same evening. The dish rack, his
   * words 2026-11-21: "Clear the dishes rack should be done the next day, so nothing left for me."
   */
  morningAfter?: string;
  /**
   * Closing chores: planned last on their day, after every other chore of either person, in ascending order and back to back when the
   * time allows. His words, 2026-11-22: "Clean the kitchen sink and take down the trash should be done in sequence at the very end once
   * everything else is done." The sink is 1, the rubbish 2. Its window may run past its usual end, up to bedtime, so the end can wait.
   */
  closing?: number;
  /**
   * Done in one go with another chore's occurrence after meal `meal` (0 breakfast, 1 lunch, 2 dinner): on a day this chore is due and that
   * occurrence is planned, it is not planned on its own; the host carries it, one person, with both lengths added, and logging the host
   * logs this one too. When the host is not planned (nobody eats that meal at home) it falls back to its own slot. His words, 2026-11-22:
   * "The kitchen cleaning should be included in the night time dish washing by default." `null` means switched off on the edit screen,
   * which the migration never overrides.
   */
  bundle?: { taskId: string; meal: number } | null;
  /**
   * This chore was split out of another one (his words, 2026-12-20: the dishes "split in 3", the bathroom "bathtub sink and toilet
   * separately"). Doings logged under `taskId` before the split count as doings of this one, only those inside `from`..`to` when given
   * (the dishes go by time of day). The old chore stays in the catalog, switched off, so the history keeps its name.
   */
  legacyOf?: { taskId: string; from?: string; to?: string };
  /** Uids allowed to do it. Empty or absent means anyone. */
  who?: string[];
  /** Replaces the learned difficulty when set. */
  weightOverride?: number;
  active: boolean;
  /** A one-off put on the day board for this day (YYYY-MM-DD); gone from the board once logged. */
  once?: string;
  /** Put away by either person, when (epoch ms): off every list, kept so the log still has its name and weight (remove.ts). */
  removed?: number;
}

export interface Member { uid: string; name: string; lang: Lang; role: 'owner' | 'member'; awayUntil?: string; share?: number }

/** A stored request to hand one planned chore to the other person. Swaps were removed on 2026-12-27: none are written any more, and only the declined ones are still read (planner.ts, oldDeclines). */
export interface SwapRecord { id: string; itemId: string; taskId: string; fromUid: string; toUid: string; state: 'open' | 'accepted' | 'declined'; at: number; start: number }

export interface Interval { start: number; end: number; label?: string; place?: string }   // epoch milliseconds

/** What happened, appended and never rewritten. */
export interface LogEvent {
  id: string;
  taskId: string;
  uid: string;
  kind: 'done' | 'skipped' | 'rescheduled' | 'dismissed';
  /** Epoch milliseconds when it ended. */
  at: number;
  start?: number;
  minutes: number;
  planned: boolean;
  effort?: number;      // 1 to 5, how hard
  dislike?: number;     // 1 to 5, how much the doer minded
  enjoyment?: number;   // 1 to 5
  /** If part was done by someone else: [uid, minutes] pairs, this event's own minutes included. */
  split?: { uid: string; minutes: number }[];
  note?: string;
  /** Done by the person the day board suggested: counts extra (Settings.pickBonus). */
  bonus?: boolean;
  /** A one-off chore that is not in the catalog (taskId is "custom"): its name. */
  custom?: string;
  /** rescheduled / dismissed: when the chore was planned to start, where it went, and why. A dismissal always has a reason. */
  plannedStart?: number;
  newStart?: number;
  reason?: Reason;
  context?: { weather?: string; busyMinutes?: number };
}

/** Why a chore was dismissed or moved. `other` carries free text in `note`. */
export type Reason = 'not_needed' | 'no_time' | 'not_enough' | 'dislike' | 'other';
export const REASONS: Reason[] = ['not_needed', 'no_time', 'not_enough', 'dislike', 'other'];

export interface Settings {
  /** Share of total burden each member should carry, by uid. Equal when absent. */
  targets?: Record<string, number>;
  windowDays: number;
  /** burden = weight * (a + b * dislike) */
  burdenA: number;
  burdenB: number;
  bufferMin: number;
  freezeMin: number;
  /** The one daily slot per person for chores that are not fixed. */
  slot: { from: string; to: string };
  lunch: { from: string; to: string };
  sleep: { from: string; to: string };
  quiet: { from: string; to: string };
  /** Data questions: a person's spot-check rate floor. */
  askFloor: number;
  /** Extra share of burden credited for doing the chore suggested to you. */
  pickBonus?: number;
  /** Days (JST, yyyy-mm-dd) someone took as their prize: what is done then counts half for each, so resting neither costs nor earns (nmxyrste1m3r). */
  restDays?: string[];
  /** Rotation: added to a person's score per doing of the same chore above the even count (planner.ts). His words, 2026-12-15 (nmxnw94wgzmm): "we want to keep variability in order to even out work". */
  rotate?: number;
  /** When each of the three meals is eaten (breakfast, lunch, dinner). A person out of home across the middle of one eats it out. */
  meals?: { from: string; to: string }[];
  /** "Go out" with no return time: assumed back after this many minutes, unless "Back home" is pressed first. */
  outDefaultMin?: number;
  /** Karma: a skip only because the chore is disliked owes this share of its weight, doubled per repeat inside `karmaRepeatDays`. */
  karmaShare?: number;
  karmaRepeatDays?: number;
  /** Doublings stop here, so one chore can never owe more than 2^this times the first penalty. */
  karmaMaxDoublings?: number;
  /** Tama a person may run ahead of the fair split in the plan before the plan stops keeping chores where they were and rebalances. */
  rebalanceTama?: number;
}

export const DEFAULT_SETTINGS: Settings = {
  windowDays: 28, burdenA: 0.6, burdenB: 0.2, bufferMin: 15, freezeMin: 120,
  slot: { from: '17:30', to: '21:30' }, lunch: { from: '12:15', to: '13:00' },
  sleep: { from: '23:30', to: '07:00' }, quiet: { from: '22:30', to: '07:30' }, askFloor: 0.1, pickBonus: 0.2,
  // Assumptions, 2026-11-22, to be corrected on More or by him: meal times, a four-hour outing, and the karma he proposed (50%, doubling
  // inside 14 days). The doubling cap (5, so at most 32 times) and the 3 tama tolerance are not his numbers.
  meals: [{ from: '07:00', to: '08:30' }, { from: '12:15', to: '13:00' }, { from: '19:00', to: '20:00' }],
  outDefaultMin: 240, karmaShare: 0.5, karmaRepeatDays: 14, karmaMaxDoublings: 5, rebalanceTama: 3,
};

/** Learned numbers for one task type. */
export interface Estimate {
  n: number;
  meanMin: number;
  /** Sample variance of minutes, 0 until two samples. */
  varMin: number;
  difficulty: number;
  /** Mean dislike by uid, from the survey and the ratings. */
  dislike: Record<string, number>;
  /** Event count since the last time the system had to ask again. */
  stableSince: number;
}

export interface PlannedItem {
  id: string;
  taskId: string;
  uid: string;
  start: number;
  end: number;
  frozen?: boolean;
  /** Fixed by a person (a drag, or a swap before those were removed): kept exactly until it is past. */
  pinned?: boolean;
  reason?: string;
  /** Chores done in the same go (TaskType.bundle), with their planned minutes; `end` already includes them. */
  with?: { taskId: string; minutes: number }[];
}
