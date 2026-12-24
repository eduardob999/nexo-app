import { useState, type ReactNode } from 'react';
import { endAfter, lengthOf, turnOff, type Hand, type NewCard } from './addmodel';
import type { Parsed, Prio } from './parse';
import { TimeField } from './TimeField';

type Open = 'day' | 'time' | 'place' | 'prio' | null;
interface Props {
  text: string;
  parsed: Parsed;
  card: NewCard;
  hand: Hand;
  off: readonly string[];
  now: Date;
  /** The day the form was opened on, which is not something he chose here. */
  day?: string | undefined;
  places: readonly string[];
  onHand: (h: Hand) => void;
  onOff: (o: string[]) => void;
}

const two = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
const plus = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const noon = (day: string) => new Date(`${day}T12:00:00`);
export function dayLabel(day: string, now: Date): string {
  if (day === ymd(now)) return 'Today';
  if (day === ymd(plus(now, 1))) return 'Tomorrow';
  const d = noon(day);
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) }).replace(',', '');
}
/** Today, tomorrow, Saturday and Monday, each once and in order. */
export function dayChoices(now: Date): { day: string; label: string }[] {
  const next = (wd: number) => plus(now, ((wd - now.getDay() + 7) % 7) || 7);
  const days = [ymd(now), ymd(plus(now, 1)), ymd(next(6)), ymd(next(1)), ymd(plus(now, 7))];
  return [...new Set(days)].sort().map((day) => ({ day, label: dayLabel(day, now) }));
}
const PRIOS: readonly [Prio, string][] = [['high', 'Now'], ['normal', 'Soon'], ['low', 'Whenever']];
const LENGTHS: readonly [number, string][] = [[30, '30 min'], [60, '1 h'], [90, '1 h 30'], [120, '2 h']];

const ICON: Record<Exclude<Open, null>, ReactNode> = {
  day: <><rect x="4" y="5" width="16" height="15" rx="3" /><path d="M4 10h16M9 3v4M15 3v4" /></>,
  time: <><circle cx="12" cy="12" r="8" /><path d="M12 7.5V12l3 2" /></>,
  place: <><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0C18.5 15.4 12 21 12 21z" /><circle cx="12" cy="10" r="2.3" /></>,
  prio: <path d="M6 21V4h11l-2.5 4L17 12H6" />,
};

/**
 * What the sentence was read as, each piece a chip. The chip itself opens the choices for it; its cross turns the piece
 * off, and the words it came from are plain words of the title again.
 */
export function AddChips({ text, parsed, card, hand, off, now, day, places, onHand, onOff }: Props) {
  const [open, setOpen] = useState<Open>(null);
  const drop = (keys: (keyof Hand)[], kinds: Parameters<typeof turnOff>[0]) => {
    const next = { ...hand };
    keys.forEach((k) => { delete next[k]; });
    // The day of the form is not in the words, so taking it off has to be remembered.
    if (keys.includes('date') && day && !parsed.date && hand.date === undefined) next.date = null;
    onHand(next);
    onOff(turnOff(kinds, text, parsed, off));
    setOpen(null);
  };
  const chip = (id: Exclude<Open, null>, on: boolean, label: string, name: string, clear?: () => void) => (
    <span className={`qa-chip qa-${id} ${on ? 'on' : ''}${id === 'prio' && card.prio === 'low' ? ' low' : ''}`}>
      <button type="button" className="qa-main" aria-expanded={open === id} aria-label={`${name}: ${label}`} onClick={() => setOpen(open === id ? null : id)}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICON[id]}</svg>
        <span className="qa-text">{label}</span>
      </button>
      {on && clear ? (
        // Pressing it must not take the keyboard away from the sentence.
        <button type="button" className="qa-x" aria-label={`Turn off ${name.toLowerCase()} ${label}`} onMouseDown={(e) => e.preventDefault()} onClick={clear}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      ) : null}
    </span>
  );
  const dueDay = card.due ? card.due.slice(0, 10) : ymd(now);
  const time = card.time;
  const end = card.dueEnd;
  const setTime = (v: string) => {
    if (!v) { drop(['time', 'end'], ['time', 'dur']); return; }
    // The length stays when the start moves.
    onHand({ ...hand, time: v, end: end && time ? endAfter(v, lengthOf(time, end)) : null });
  };
  const near = places.slice(0, 8);
  return (
    <>
      <div className="qa-chips">
        {chip('day', !!card.date, dayLabel(dueDay, now), 'Day', () => drop(['date'], ['date']))}
        {chip('time', !!time, time ? `${time}${end ? `–${end}` : ''}` : 'Time', 'Time', () => drop(['time', 'end'], ['time', 'dur']))}
        {chip('place', !!card.place, card.place ?? 'Place', 'Place', () => drop(['place'], ['place']))}
        {chip('prio', card.prio !== 'normal', PRIOS.find(([v]) => v === card.prio)?.[1] ?? 'Soon', 'Priority', () => drop(['prio'], ['prio']))}
      </div>
      {open === 'day' ? (
        <div className="qa-panel" role="group" aria-label="Day">
          {dayChoices(now).map((c) => (
            <button type="button" key={c.day} className="qa-pick" aria-pressed={dueDay === c.day} onClick={() => { onHand({ ...hand, date: c.day }); setOpen(null); }}>{c.label}</button>
          ))}
          <label className="qa-date"><span>Other day</span>
            <input type="date" value={dueDay} min={ymd(now)} onChange={(e) => { if (/^20\d\d-/.test(e.target.value)) onHand({ ...hand, date: e.target.value }); }} />
          </label>
        </div>
      ) : null}
      {open === 'time' ? (
        <div className="qa-panel" role="group" aria-label="Time">
          <TimeField label="Starts" value={time ?? ''} clearLabel="No time" onChange={setTime} />
          {time ? <TimeField label="Ends" value={end ?? ''} clearLabel="No end" onChange={(v) => onHand({ ...hand, time, end: v || null })} /> : null}
          {time ? (
            <span className="qa-lengths">
              {LENGTHS.map(([m, label]) => (
                <button type="button" key={m} className="qa-pick" aria-pressed={!!end && lengthOf(time, end) === m} onClick={() => onHand({ ...hand, time, end: endAfter(time, m) })}>{label}</button>
              ))}
            </span>
          ) : null}
        </div>
      ) : null}
      {open === 'place' ? (
        <div className="qa-panel" role="group" aria-label="Place">
          <label className="sr" htmlFor="qa-place">Place</label>
          <input id="qa-place" className="qa-input" type="text" placeholder="Where" value={hand.place ?? card.place ?? ''} maxLength={120} autoComplete="off"
            onChange={(e) => onHand({ ...hand, place: e.target.value })}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); setOpen(null); } }} />
          {near.map((p) => (
            <button type="button" key={p} className="qa-pick" aria-pressed={card.place === p} onClick={() => { onHand({ ...hand, place: p }); setOpen(null); }}><span className="qa-text">{p}</span></button>
          ))}
        </div>
      ) : null}
      {open === 'prio' ? (
        <div className="qa-panel" role="group" aria-label="Priority">
          {PRIOS.map(([v, label]) => (
            <button type="button" key={v} className="qa-pick" aria-pressed={card.prio === v} onClick={() => { onHand({ ...hand, prio: v }); setOpen(null); }}>{label}</button>
          ))}
        </div>
      ) : null}
    </>
  );
}
