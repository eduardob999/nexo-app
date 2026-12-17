import type { Card } from './types';
import { bandOf, onTodayBoard, todayYmd, type Band } from './urgency';

/** Bands that count as "needs him today" on the installed app's icon. Progress, prep and other stay quiet. */
const BADGE_BANDS: ReadonlySet<Band> = new Set<Band>(['alarm', 'incoming', 'qa', 'urgent', 'overdue', 'today']);

/** How many cards on his Today board need him today. Pure. */
export function badgeCount(cards: Card[], now: Date): number {
  const today = todayYmd(now);
  return cards.filter((c) => {
    // INFO asks nothing of him, so it never raises the number.
    if (c.status === 'done' || c.for === 'nexo' || c.type === 'INFO' || !onTodayBoard(c, now)) return false;
    const band = bandOf(c, now);
    // An assignment is pinned however far off; on the icon it counts only once it is due today or late.
    if (band === 'assignment') return !!c.due && c.due.slice(0, 10) <= today;
    return BADGE_BANDS.has(band);
  }).length;
}

interface BadgeNavigator { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> }

/** Shows the count on the home-screen icon where the platform supports it (installed PWA); a no-op elsewhere. */
export function showBadge(n: number, nav: BadgeNavigator = navigator as unknown as BadgeNavigator): void {
  try {
    if (n > 0) void nav.setAppBadge?.(n)?.catch(() => {});
    else void nav.clearAppBadge?.()?.catch(() => {});
  } catch { /* unsupported */ }
}
