/**
 * The date a joined card gets: the earliest day, and on that day the one with an hour. As text '2027-01-05' sorts before
 * '2027-01-05T14:00', which lost the hour and its reminder. The same rule as `_join` on the PC (PM relaunch/sync_core.py).
 */
export function joinedDue(dues: readonly (string | null | undefined)[]): string | undefined {
  const key = (d: string) => `${d.slice(0, 10)}${d.length > 10 ? '0' : '1'}${d}`;
  return dues.filter((d): d is string => !!d).sort((a, b) => (key(a) < key(b) ? -1 : 1))[0];
}
