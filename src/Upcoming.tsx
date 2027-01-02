import { firstRide } from './tripOptions';
import { memo, startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { addDays, buildAgenda, dayText, daysBetween, freeText, gapDates, hm, probe, weekOf, type Agenda, type DaySection, type Item } from './agenda';
import { assignmentHeat } from './assignment';
import { cardTags, placeLabel, ringClass, tagKey } from './cardmeta';
import { FindButton } from './find/FindButton';
import { returning } from './nav';
import { isNewCard } from './seen';
import { HoldRing } from './HoldRing';
import { isQuiet } from './quiet';
import type { Card } from './types';
import { SwipeHints } from './ui/SwipeHints';
import { useSwipe } from './ui/swipe';
import { bandOf } from './urgency';
import './upcoming.css';

interface Props {
  cards: Card[];
  now: Date;
  onDone: (card: Card) => void;
  onSeen?: ((card: Card) => void) | undefined;
  onLater?: ((card: Card) => void) | undefined;
  /** Opens the add form with this day filled in. */
  onAdd?: ((day: string) => void) | undefined;
  /** Ids of cards with an unsent draft: Done asks first on those. */
  withDraft?: Set<string>;
}

const NONE = new Set<string>();
const still = (): boolean => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
/** Writing a date out is slow on a phone, and the strip writes the same ones again on every day the list passes. */
const written = new Map<string, string>();
const longDay = (d: string) => { let t = written.get(d); if (!t) { t = dayText(d, { weekday: 'long', day: 'numeric', month: 'long' }); written.set(d, t); } return t; };
const shortDay = (d: string) => dayText(d, { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');

/** What he had opened here, so coming back from a card finds the same list and the page lands where he left it. */
const kept: { pick: string | null; late: boolean } = { pick: null, late: false };

interface RowProps {
  item: Item;
  now: Date;
  /** Says "all day" or "any time". Written once for a run of rows, read out on each. */
  lead?: boolean;
  /** In the overdue list the day stands where the time is. */
  dated?: boolean;
  draft: boolean;
  onDone: (card: Card) => void;
  onSeen?: ((card: Card) => void) | undefined;
  onLater?: ((card: Card) => void) | undefined;
}

function When({ item, lead, dated }: { item: Item; lead: boolean; dated: boolean }) {
  const { kind, start, end } = item;
  if (dated) return <span className="ag-when"><b>{dayText(item.day, { day: 'numeric', month: 'short' })}</b>{start !== null ? <span>{hm(start)}</span> : null}</span>;
  if (start === null) {
    const word = kind === 'due' ? 'due' : kind === 'notice' ? 'all day' : 'any time';
    return <span className={`ag-when quiet${kind === 'due' ? ' is-due' : ''}`}><span className={lead ? undefined : 'sr'}>{word}</span></span>;
  }
  return (
    <span className={`ag-when${kind === 'due' ? ' is-due' : kind === 'trip' ? ' is-trip' : ''}`}>
      {kind === 'due' ? <span>due</span> : kind === 'trip' && item.planned === undefined ? <span>{(firstRide(item.card.plan?.out)?.word ?? 'leave').toLowerCase()}</span> : null}
      <b>{hm(start)}</b>
      {end !== null ? <span><span className="sr">to </span>{hm(end)}</span> : null}
    </span>
  );
}

/** One card: a tap opens it, the ring or a swipe right marks it done, a swipe left picks another day. */
const Row = memo(function Row({ item, now, lead = true, dated = false, draft, onDone, onSeen, onLater }: RowProps) {
  const { card, kind, trip } = item;
  const swipe = useSwipe({ onRight: () => onDone(card), onLeft: onLater ? () => onLater(card) : undefined, leaves: !draft });
  const title = card.title ?? card.id;
  const quiet = isQuiet(card, now);
  const heat = kind === 'due' ? assignmentHeat(card, now) : null;
  const place = placeLabel(card);
  const tags = cardTags(card).filter((t) => t !== 'TASK' && !(t === 'TRIP' && trip));   // "leave" in front of the time says it already
  const way = trip ? [trip.arrive !== undefined ? `arrive ${hm(trip.arrive)}` : '', trip.backLeave !== undefined ? `back ${hm(trip.backLeave)}${trip.backArrive !== undefined ? ` to ${hm(trip.backArrive)}` : ''}` : ''].filter(Boolean).join(', ') : '';
  const old = item.planned !== undefined ? `plan was to leave ${hm(item.planned)}` : '';
  // Finishing a session does not finish the report, so a booked time has nothing to tick or swipe.
  if (item.booked) return (
    <li className="row ag-row ag-booked">
      <When item={item} lead={lead} dated={dated} />
      <span className="ring" aria-hidden="true" />
      <a className="row-main link" href={`#/card/${card.id}`}>
        <span className="row-title">{title}</span>
        <span className="ag-meta"><span>{(card.type ?? '').toUpperCase() === 'ASSIGNMENT' ? 'Time to work on it' : 'On your calendar'}</span></span>
      </a>
    </li>
  );
  return (
    <li {...swipe} data-card={card.id} className={`row swipes ag-row band-${bandOf(card, now)}${ringClass(card)}${heat ? ` ag-due heat-${heat.level}` : ''}${quiet ? ' quiet' : ''}`}>
      <SwipeHints />
      <When item={item} lead={lead} dated={dated} />
      <HoldRing title={title} onDone={() => onDone(card)} onSeen={onSeen ? () => onSeen(card) : undefined} />
      <a className="row-main link" href={`#/card/${card.id}`} draggable={false}>
        <span className="row-title">{!quiet && isNewCard(card) ? <i className="new-dot" role="img" aria-label="New message from Nexo" /> : null}{title}</span>
        {tags.length || quiet || heat || card.ready || draft || way || old || place || item.until ? (
          <span className="ag-meta">
            {tags.map((t) => <span key={t} className={`tagchip tag-${tagKey(t)}`}>{t}</span>)}
            {card.ready ? <span className="tagchip tag-progress">In progress</span> : null}
            {quiet ? <span className="tagchip">Seen</span> : null}
            {heat ? <span className={`heat-chip heat-${heat.level}`}>{heat.label}</span> : null}
            {item.until ? <span>until {shortDay(item.until)}</span> : null}
            {way ? <span className="ag-way">{way}</span> : null}
            {old ? <span className="ag-way">{old}</span> : null}
            {place ? <span>{place}</span> : null}
            {draft ? <span className="draft-flag">Draft</span> : null}
          </span>
        ) : null}
        {item.clash ? (
          <span className="ag-clash">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 4 2.8 20h18.4zM12 10v4.5M12 17.3v.2" /></svg>
            {item.clash}
          </span>
        ) : null}
      </a>
    </li>
  );
});

interface ListProps { now: Date; withDraft: Set<string>; onDone: (card: Card) => void; onSeen?: ((card: Card) => void) | undefined; onLater?: ((card: Card) => void) | undefined }

function Rows({ items, dated, nowAt, now, withDraft, onDone, onSeen, onLater }: ListProps & { items: Item[]; dated?: boolean; /** Draw the line of the present minute here. */ nowAt?: number | undefined }) {
  // Only between what has begun and what has not: before the first or after the last it would say nothing.
  const line = nowAt === undefined ? 0 : items.filter((i) => (i.start ?? 0) <= nowAt).length;
  return (
    <ul className="rows panel-flat ag-rows">
      {items.map((i, k) => [
        k === line && k > 0 && nowAt !== undefined ? <li key="now" className="ag-now"><span>Now {hm(nowAt)}</span></li> : null,
        <Row key={i.booked ? `${i.card.id}-${i.start}` : i.card.id} item={i} now={now} dated={!!dated} lead={k === 0 || items[k - 1]?.kind !== i.kind} draft={withDraft.has(i.card.id)} onDone={onDone} onSeen={onSeen} onLater={onLater} />,
      ])}
    </ul>
  );
}

function Day({ s, a, onAdd, ...list }: ListProps & { s: DaySection; a: Agenda; onAdd?: ((day: string) => void) | undefined }) {
  const away = daysBetween(a.today, s.day);
  const nothing = s.untimed.length + s.timed.length === 0;
  return (
    <section className="ag-day" data-day={s.day} aria-label={longDay(s.day)}>
      <div className="ag-head">
        <h2><b>{shortDay(s.day)}</b> <span>{away === 0 ? 'Today' : away === 1 ? 'Tomorrow' : `in ${away} days`}</span></h2>
        {onAdd ? (
          <button type="button" className="ag-add" aria-label={`Add on ${longDay(s.day)}`} onClick={() => onAdd(s.day)}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
          </button>
        ) : null}
      </div>
      {s.during.map((i) => <a key={i.card.id} className="ag-during" href={`#/card/${i.card.id}`}>{i.card.title ?? i.card.id}, until {shortDay(i.until as string)}</a>)}
      {nothing ? <p className="ag-none">{a.lastDay === a.today && away === 0 ? 'Nothing scheduled from today on.' : 'Nothing on this day.'}</p> : null}
      {s.untimed.length ? <Rows items={s.untimed} {...list} /> : null}
      {s.timed.length ? <Rows items={s.timed} nowAt={away === 0 ? a.min : undefined} {...list} /> : null}
    </section>
  );
}

/** The days drawn at once when the screen opens. The rest follow straight after, so a long list does not hold it back. */
const FIRST = 8;

const List = memo(function List({ a, late, onLate, onAdd, ...list }: ListProps & { a: Agenda; late: boolean; onLate: () => void; onAdd?: ((day: string) => void) | undefined }) {
  const [all, setAll] = useState(returning);
  useEffect(() => { startTransition(() => setAll(true)); }, []);
  const nLate = a.overdue.length;
  const nPast = a.passed.length;
  const alone = a.sections.length === 2 && a.lastDay === a.today && (a.sections[0] as DaySection).untimed.length + (a.sections[0] as DaySection).timed.length === 0;
  return (
    <>
      {nLate + nPast + a.undated.length > 0 ? (
        <div className="ag-aside">
          {nLate + nPast > 0 ? (
            <button type="button" className={`chip-btn ag-late${nLate ? ' is-late' : ''}`} aria-expanded={late} onClick={onLate}>
              {[nLate ? `${nLate} overdue` : '', nPast ? `${nPast} past ${nPast === 1 ? 'notice' : 'notices'}` : ''].filter(Boolean).join(', ')}
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
            </button>
          ) : null}
          {a.undated.length > 0 ? <button type="button" className="chip-btn" onClick={() => document.getElementById('ag-undated')?.scrollIntoView({ behavior: 'auto', block: 'start' })}>{a.undated.length} with no date</button> : null}
        </div>
      ) : null}
      {late && nLate + nPast > 0 ? <div id="ag-past" className="ag-past"><Rows items={[...a.overdue, ...a.passed]} dated {...list} /></div> : null}
      {(all ? a.sections : a.sections.slice(0, FIRST)).map((s) => (s.type === 'day'
        ? <Day key={s.day} s={s} a={a} onAdd={onAdd} {...list} />
        : alone ? null : (
          <p key={`gap-${s.day}`} className="ag-gap" {...(s.last ? { 'data-day': s.day } : {})}>
            {s.last ? <span>{gapDates(s)}</span> : null}<b>{freeText(s, a.today)}</b>
          </p>
        )))}
      {a.undated.length > 0 ? (
        <section id="ag-undated" className="ag-day">
          <div className="ag-head"><h2><b>No date</b></h2></div>
          <ul className="rows panel-flat ag-rows no-when">
            {a.undated.map((c) => <Row key={c.id} item={{ card: c, kind: 'any', day: '', start: null, end: null }} now={list.now} draft={list.withDraft.has(c.id)} onDone={list.onDone} onSeen={list.onSeen} onLater={list.onLater} />)}
          </ul>
        </section>
      ) : null}
    </>
  );
});

interface WeekProps { monday: string; near: boolean; away: boolean; today: string; marks: Agenda['marks']; /** The day the list is on, and the one Tab stops at; empty when in another week. */ at: string; stop: string; onDay: (day: string) => void }

/** One week of the strip. While the list scrolls only the weeks the mark leaves and enters are drawn again. */
const Week = memo(function Week({ monday, near, away, today, marks, at, stop, onDay }: WeekProps) {
  return (
    <div className="ag-week" {...(away ? { 'aria-hidden': true } : {})}>
      {near ? Array.from({ length: 7 }, (_x, i) => {
        const d = addDays(monday, i);
        const m = marks.get(d);
        const gone = d < today;
        return (
          <button key={d} type="button" data-d={d} tabIndex={d === stop ? 0 : -1} onClick={() => onDay(d)}
            className={`ag-d${d === at ? ' sel' : ''}${d === today ? ' today' : ''}${gone ? ' gone' : ''}`}
            aria-pressed={d === at} aria-disabled={gone && !m} {...(d === today ? { 'aria-current': 'date' as const } : {})}
            aria-label={`${longDay(d)}${m ? `, ${m.n} ${m.n === 1 ? 'card' : 'cards'}${m.due ? ', a deadline' : ''}` : ''}`}>
            <span className="dow">{'MTWTFSS'[i]}</span>
            <span className="dom">{Number(d.slice(8))}</span>
            <span className="marks">{m && (m.n > 1 || !m.due) ? <i /> : null}{m?.due ? <i className="due" /> : null}</span>
          </button>
        );
      }) : null}
    </div>
  );
});

/** The most weeks the strip runs to. A card further out is still in the list. */
const MAX_WEEKS = 156;

/**
 * The week on top. A swipe, the arrows or the arrow keys look at other weeks without moving the list; a day goes to it.
 * `at` is the day the list is on; when it changes the strip follows.
 */
function Weeks({ a, at, onDay }: { a: Agenda; at: string; onDay: (day: string) => void }) {
  const first = weekOf(a.today);
  const count = Math.min(MAX_WEEKS, Math.max(9, daysBetween(first, a.lastDay) / 7 + 2 | 0));
  const weekAt = Math.min(count - 1, Math.max(0, Math.floor(daysBetween(first, at) / 7)));
  const box = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(weekAt);
  const placed = useRef(false);
  const focusOn = useRef<string | null>(null);
  const turn = (w: number, smooth = true) => {
    const el = box.current;
    if (!el) return;
    const to = Math.min(count - 1, Math.max(0, w));
    const near = Math.abs(to * el.clientWidth - el.scrollLeft) <= el.clientWidth * 1.5;
    el.scrollTo({ left: to * el.clientWidth, behavior: smooth && near && !still() ? 'smooth' : 'auto' });
    if (!near || !smooth) setShown(to);
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => { turn(weekAt, placed.current); }, [weekAt, at]);
  useEffect(() => { const id = window.setTimeout(() => { placed.current = true; }, 400); return () => window.clearTimeout(id); }, []);
  // A turned phone or a resized window keeps the week it was on.
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    let width = el.clientWidth;
    const ro = new ResizeObserver(() => { if (el.clientWidth !== width) { width = el.clientWidth; el.scrollTo({ left: shownRef.current * width, behavior: 'auto' }); } });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const shownRef = useRef(shown);
  shownRef.current = shown;
  useLayoutEffect(() => {
    if (!focusOn.current) return;
    box.current?.querySelector<HTMLElement>(`[data-d="${focusOn.current}"]`)?.focus({ preventScroll: true });
    focusOn.current = null;
  });

  const monday = addDays(first, shown * 7);
  const sunday = addDays(monday, 6);
  const year = { month: 'short', year: 'numeric' } as const;
  const month = monday.slice(0, 7) === sunday.slice(0, 7) ? dayText(monday, { month: 'long', year: 'numeric' })
    : `${dayText(monday, monday.slice(0, 4) === sunday.slice(0, 4) ? { month: 'short' } : year)} to ${dayText(sunday, year)}`;
  /** One stop for Tab: the day the list is on, or the first day of the week being looked at. */
  const stop = at >= monday && at <= sunday ? at : shown === 0 ? a.today : monday;
  const [, redraw] = useState(0);
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const from = (e.target as HTMLElement).dataset?.['d'];
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, PageUp: -7, PageDown: 7 }[e.key];
    if (!from || (by === undefined && e.key !== 'Home')) return;
    e.preventDefault();
    const to = by === undefined ? a.today : addDays(from, by);
    const w = Math.floor(daysBetween(first, to) / 7);
    if (w < 0 || w >= count) return;
    focusOn.current = to;
    if (w !== shown) turn(w, false);
    redraw((n) => n + 1);
  };
  const away = at !== a.today || shown !== 0;
  const go = useRef(onDay);
  go.current = onDay;
  const pick = useCallback((d: string) => go.current(d), []);

  return (
    <div className="ag-bar">
      <div className="ag-month">
        <b aria-live="polite">{month}</b>
        <button type="button" className={`ag-today${away ? '' : ' off'}`} disabled={!away} onClick={() => { turn(0); onDay(a.today); }}>Today</button>
        <button type="button" className="ag-turn" aria-label="Week before" disabled={shown === 0} onClick={() => turn(shown - 1)}><Chevron d="m15 6-6 6 6 6" /></button>
        <button type="button" className="ag-turn" aria-label="Week after" disabled={shown >= count - 1} onClick={() => turn(shown + 1)}><Chevron d="m9 6 6 6-6 6" /></button>
      </div>
      <div className="ag-weeks" ref={box} role="group" aria-label="Days" onKeyDown={onKey}
        onScroll={(e) => { const el = e.currentTarget; if (el.clientWidth) { const w = Math.round(el.scrollLeft / el.clientWidth); if (w !== shown) setShown(w); } }}>
        {Array.from({ length: count }, (_, w) => (
          <Week key={w} monday={addDays(first, w * 7)} near={Math.abs(w - shown) <= 2} away={w !== shown} today={a.today} marks={a.marks}
            at={w === weekAt ? at : ''} stop={w === shown ? stop : ''} onDay={pick} />
        ))}
      </div>
    </div>
  );
}
const Chevron = ({ d }: { d: string }) => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;

/**
 * The agenda: a week strip that stays on top, and every day from today on in order, with the empty stretches folded.
 * The day at the top of the list is the day marked in the strip.
 */
export function Upcoming({ cards, now, onDone, onSeen, onLater, onAdd, withDraft = NONE }: Props) {
  // The app draws every five seconds; the days only change with the cards or the minute.
  const minute = Math.floor(now.getTime() / 60_000);
  const [pick, setPick] = useState(kept.pick);
  const [late, setLate] = useState(kept.late);
  const a = useMemo(() => buildAgenda(cards, new Date(minute * 60_000), pick), [cards, minute, pick]);
  const at0 = useMemo(() => new Date(minute * 60_000), [minute]);
  const [at, setAt] = useState(a.today);
  const list = useRef<HTMLDivElement>(null);
  /** The day he tapped keeps the mark until he scrolls himself: near the end of the list it cannot reach the top. */
  const held = useRef(false);
  const goal = useRef<string | null>(null);

  const latest = useRef({ onDone, onSeen, onLater, onAdd });
  latest.current = { onDone, onSeen, onLater, onAdd };
  const done = useCallback((c: Card) => latest.current.onDone(c), []);
  const seen = useCallback((c: Card) => latest.current.onSeen?.(c), []);
  const later = useCallback((c: Card) => latest.current.onLater?.(c), []);
  const add = useCallback((d: string) => latest.current.onAdd?.(d), []);
  const flip = useCallback(() => setLate((v) => { kept.late = !v; return !v; }), []);
  const draftKey = [...withDraft].sort().join('|');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const drafts = useMemo(() => withDraft, [draftKey]);

  const barHeight = () => document.querySelector<HTMLElement>('.ag-bar')?.offsetHeight ?? 0;
  const read = useCallback(() => {
    const top = document.querySelector<HTMLElement>('.ag-bar');
    if (top) top.toggleAttribute('data-stuck', top.getBoundingClientRect().top <= 0.5 && window.scrollY > 0);
    if (held.current || !list.current) return;
    const bar = barHeight();
    const line = bar + 16 + probe(window.scrollY, document.documentElement.scrollHeight - window.innerHeight, window.innerHeight - bar);
    let day: string | undefined;
    for (const el of list.current.querySelectorAll<HTMLElement>('[data-day]')) {
      if (el.getBoundingClientRect().top > line) break;
      day = el.dataset['day'];
    }
    setAt(day ?? a.today);
  }, [a.today]);
  useEffect(() => {
    let frame = 0;
    const on = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; read(); }); };
    const free = () => { held.current = false; };
    const mine = ['touchstart', 'wheel', 'keydown', 'pointerdown'] as const;
    window.addEventListener('scroll', on, { passive: true });
    window.addEventListener('resize', on);
    mine.forEach((n) => window.addEventListener(n, free, { passive: true }));
    on();
    return () => { cancelAnimationFrame(frame); window.removeEventListener('scroll', on); window.removeEventListener('resize', on); mine.forEach((n) => window.removeEventListener(n, free)); };
  }, [read]);

  const scrollTo = (y: number) => {
    const far = Math.abs(y - window.scrollY) > window.innerHeight * 3;
    window.scrollTo({ top: Math.max(0, y), behavior: far || still() ? 'auto' : 'smooth' });
  };
  // After the list has the day in it.
  useLayoutEffect(() => {
    const d = goal.current;
    if (!d) return;
    goal.current = null;
    const el = d < a.today ? document.getElementById('ag-past') : list.current?.querySelector(`[data-day="${d}"]`);
    if (el) scrollTo(d === a.today ? 0 : el.getBoundingClientRect().top + window.scrollY - barHeight() - 4);
  });
  const [, redraw] = useState(0);
  const goDay = (d: string) => {
    if (d < a.today) {
      if (!a.marks.has(d)) return;
      setLate(true);
      kept.late = true;
    } else {
      held.current = true;
      setAt(d);
      if (!a.sections.some((s) => s.type === 'day' && s.day === d)) { setPick(d); kept.pick = d; }
    }
    goal.current = d;
    redraw((n) => n + 1);
  };

  return (
    <main className="screen ag">
      <header className="top">
        <div>
          <span className="kicker">{shortDay(a.today).toUpperCase()}</span>
          <h1>Upcoming</h1>
        </div>
        <FindButton />
      </header>
      <Weeks a={a} at={at < a.today ? a.today : at} onDay={goDay} />
      <div ref={list}>
        <List a={a} now={at0} late={late} onLate={flip} withDraft={drafts} onDone={done} onSeen={onSeen ? seen : undefined} onLater={onLater ? later : undefined} onAdd={onAdd ? add : undefined} />
      </div>
    </main>
  );
}
