import type { Card } from '../types';
import { daysTo, inDays, plansWith } from './model';
import { usePlans } from './store';
import './plans.css';

/** Under a card's title: the plan it belongs to, or a small way to put it in one. */
export function PlanLine({ uid, card }: { uid: string; card: Card }) {
  const plans = usePlans(uid);
  if (!plans) return null;
  const mine = plansWith(plans, card.id), now = new Date();
  if (mine.length) return <>{mine.map((p) => <a key={p.id} className="plan-line" href={`#/plans/${encodeURIComponent(p.id)}`}><i aria-hidden="true" /><b>{p.name}</b>{p.day ? <span>{inDays(daysTo(p.day, now))}</span> : null}<em aria-hidden="true">›</em></a>)}</>;
  if (card.status === 'done') return null;
  return <a className="plan-line add" href={`#/plans/add/${encodeURIComponent(card.id)}`}>Add to a plan</a>;
}
