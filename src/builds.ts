import type { Build } from './types';
import { stamp } from './stamp';

const ms = (iso: string | undefined) => Date.parse(iso ?? '') || 0;
const over = (b: Build) => b.state === 'live' || b.state === 'stopped';

/** What stands on Today: everything in hand, and what has ended until he has opened its card since. `told` are cards the News section already shows. Pure. */
export function buildsNow(builds: readonly Build[] | undefined, seen: Readonly<Record<string, string>>, told: ReadonlySet<string>): Build[] {
  const rank = { building: 0, queued: 1, live: 2, stopped: 2 };
  return (builds ?? []).filter((b) => b.state in rank && (!over(b) || (!told.has(b.cardId) && ms(seen[b.cardId]) <= ms(b.endedAt ?? b.since)))).sort((a, b) => rank[a.state] - rank[b.state]);
}

export function buildText(b: Build, now: Date): string {
  const at = stamp(over(b) ? b.endedAt ?? b.since : b.since, now).replace(/^Today/, 'today');
  return b.state === 'building' ? `Being built since ${at}` : b.state === 'queued' ? `In the queue since ${at}` : b.state === 'live' ? `Live since ${at}` : `Stopped ${at}, not finished`;
}
