import { onDay, localDue } from './later';
import { isTrip } from './trips';
import type { Card } from './types';
import { bandOf, meetingLink, todayYmd, underWay } from './urgency';

/** These happen at their time or have a real deadline: once past, tomorrow is not where they belong. */
const FIXED = /TRIP|CLASS|LECTURE|MEETING|CALL|ASSIGNMENT|HOLIDAY|INFO|QUESTION|ANSWER/;

/** Whether a card from an earlier day can go to tomorrow with one tap. */
export function canMoveTomorrow(card: Card, now: Date): boolean {
  const due = localDue(card.due);
  if (!due || due.slice(0, 10) >= todayYmd(now) || card.status === 'done' || card.relay) return false;
  if (underWay(card, now) || !['overdue', 'urgent'].includes(bandOf(card, now))) return false;
  return !FIXED.test((card.type ?? '').toUpperCase()) && !isTrip(card) && !card.plan && !meetingLink(card);
}

/** Tomorrow, at the card's own hour when it has one. */
export function tomorrowDue(card: Card, now: Date): string {
  return onDay(localDue(card.due), todayYmd(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)));
}
