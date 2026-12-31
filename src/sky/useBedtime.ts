import { useEffect, useState } from 'react';
import type { WakeDoc } from '../alarm';
import type { SleepRec } from '../sleepmodel';
import type { Card } from '../types';

/** Tonight's bedtime matters to the sky from the evening on. In the morning the night's plan is over and nothing is dimmed. */
export const isEvening = (now: Date): boolean => now.getHours() >= 18 || now.getHours() < 5;

/** Tonight's planned bedtime, the one Today shows, in the evening only. Worked out every ten minutes at most, from what is already on the phone. */
export function useBedtime(recs: SleepRec[], cards: Card[], wake: WakeDoc | null, enabled: boolean): number | undefined {
  const [bed, setBed] = useState<number>();
  const [slot, setSlot] = useState(() => Math.floor(Date.now() / 600_000));
  useEffect(() => {
    if (!enabled) return undefined;
    const t = window.setInterval(() => setSlot(Math.floor(Date.now() / 600_000)), 60_000);
    return () => window.clearInterval(t);
  }, [enabled]);
  useEffect(() => {
    const now = new Date();
    if (!enabled || !recs.length || !isEvening(now)) { setBed(undefined); return undefined; }
    let live = true;
    void Promise.all([import('../sleepmodel'), import('../alarm')]).then(([m, a]) => {
      if (live) setBed(m.planSleep({ recs, cards, now, prefs: a.fullPrefs(wake?.prefs) }).bedAt.getTime());
    }).catch(() => {});
    return () => { live = false; };
  }, [enabled, recs, cards, wake, slot]);
  return bed;
}
