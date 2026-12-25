import { useEffect, useState } from 'react';

/** How long the cards may take before the screen says why they are not there. */
export const SLOW_MS = 6000;

/**
 * Shown while no card has been read yet, neither saved on the phone nor from the server. An empty screen in that moment said
 * "Nothing needs you" on a day with five things due.
 */
export function CardsComing({ what = 'cards' }: { what?: string }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => { const t = window.setTimeout(() => setSlow(true), SLOW_MS); return () => window.clearTimeout(t); }, []);
  return <p className="cards-coming" role="status">{slow ? `Your ${what} have not arrived yet. They open here as soon as the connection answers.` : `Getting your ${what}`}</p>;
}

/** Nothing read yet. An empty answer from the server itself is a real empty day. */
export const notRead = (cards: readonly unknown[], fromCache: boolean): boolean => fromCache && cards.length === 0;
