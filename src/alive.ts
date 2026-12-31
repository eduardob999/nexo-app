/** Whether the PC is still working on something it took. Pure. */

/** How long a message may sit unread before the PC is said to be off. The responders pick one up in about a second. */
export const UNREACHED_MS = 45_000;
/** The PC writes `beatAt` once a minute while it works, so three minutes without one means it has stopped. */
export const STOPPED_MS = 3 * 60_000;
/** What the PC says while it only waits; it sends no beats then. */
const WAITS = /^(Waiting for|Usage limit|Answering beside)/;

export interface Work { ts: string; note?: string | undefined; beatAt?: string | undefined; startedAt?: string | undefined }

export const ms = (iso: string | undefined): number => Date.parse(iso ?? '') || 0;

/** `seen` is the latest other sign of life: a change of the message on this screen, or an answer to an earlier one. */
export function hasStopped(w: Work, now: number, seen = 0): boolean {
  if (WAITS.test(w.note ?? '')) return false;
  return now - Math.max(ms(w.ts), ms(w.beatAt), ms(w.startedAt), seen) > STOPPED_MS;
}
