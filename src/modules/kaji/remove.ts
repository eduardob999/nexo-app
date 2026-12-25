import { kept } from '../../kept';
import { flash } from '../../toast';
import { t } from './i18n';
import type { Lang, LogEvent, TaskType } from './model';
import type { KajiActions } from './ui';

/**
 * Removing what is finished. His words, 2026-12-25 (nmy3348oq1k5): "In Kaji, there is no option to delete or discard tasks that have
 * already been done. We need to get this implemented both for me and for Carla." Two different things sit on the screens after a task is
 * done, and each has its own remove:
 *  - the record of having done it (Done recently, History): deleted, so a mistaken one stops counting in the balance and the statistics.
 *    Only the doer's own, which is also what the rules allow.
 *  - a chore that is only ever logged, never planned (the one-offs in Chores): put away, never deleted, because the log points at it for
 *    its name and its weight. Nothing already counted changes, and it can be put back.
 */

/** A chore can be put away when no plan depends on it: one that is only logged when done, or one that is already switched off. */
export const canPutAway = (x: TaskType): boolean => !x.removed && (Boolean(x.freq.adhoc) || !x.active);

/** `active` goes off with it, so the planner, the pick lists and the calendar service, which only know `active`, leave it alone too. */
export const putAway = (x: TaskType, now: number): TaskType => ({ ...x, active: false, removed: now });

/** Back as it was: a logged-only chore is switched on again; one that was switched off before (the old split dishes) stays off. */
export function putBack(x: TaskType): TaskType {
  const { removed: _gone, ...rest } = x;
  void _gone;
  return { ...rest, active: Boolean(x.freq.adhoc) };
}

const save = (p: Promise<unknown>, lang: Lang) => { kept(p).catch((e: unknown) => { console.error('[kaji] Could not remove or put back.', e); flash(t(lang, 'removeFailed'), 'warn'); }); };

/** The record goes at once and the same record, with the same id, comes back with Undo. */
export function removeDone(actions: KajiActions, lang: Lang, e: LogEvent, name: string): void {
  save(actions.undo(e.id), lang);
  flash(t(lang, 'doneRemoved').replace('{n}', name), 'ok', { label: t(lang, 'undo'), run: () => save(actions.restoreLog(e), lang) });
}

export function removeChore(actions: KajiActions, lang: Lang, x: TaskType, name: string): void {
  const gone = putAway(x, Date.now());
  save(actions.saveTask(gone, x), lang);
  flash(t(lang, 'choreRemoved').replace('{n}', name), 'ok', { label: t(lang, 'undo'), run: () => save(actions.saveTask(x, gone), lang) });
}
export const restoreChore = (actions: KajiActions, lang: Lang, x: TaskType): void => save(actions.saveTask(putBack(x), x), lang);
