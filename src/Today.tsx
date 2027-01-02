import { oneLine } from './linkify';
import { canMoveTomorrow } from './overdue';
import { RowAnswers, RowReply, RowSaid } from './RowReply';
import { waitOf, waitSummary } from './callfor';
import { CardsComing, notRead } from './CardsComing';
import { DISCARD_REASONS, tickItem } from './cards.ts';
import { Depart, type DepartStore } from './Depart';
import { auth } from './firebase';
import { lazy, memo, Suspense, useCallback, useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { cardTags, holidayLine, onMap, placeLabel, placeUrl, ringClass, tagKey } from './cardmeta';
import { isHis, nexoSection, SECTION_LABEL, SECTION_ORDER } from './nexo';
import { NexoPanel } from './NexoPanel';
import { dayCount, nowAt, tripDay, tripPhase, tripTitle, type NowPick } from './nowpick';
import { clipsAt } from './nowclips';
import { useFold } from './useFold';
import { StudyBlock } from './eco/Study';
import { Clipboard } from './Clipboard';
import { News } from './News';
import { buildsNow } from './builds';
import { newsOf, type Asked } from './news';
import { isNew, markSeen, SEEN_EVENT, seenStore, seenTimes } from './seen';
import { untilLabel } from './sleep';
import { FindButton } from './find/FindButton';
import { useSwipe } from './ui/swipe';
import { SwipeHints } from './ui/SwipeHints';
import { TodayStrip } from './TodayStrip';
import { BringList, TripTicket } from './TripTicket';
import { bringList, carried, currentTrip, isTrip } from './trips';
import { effective, firstRide } from './tripOptions';
import { cardContacts } from './contacts';
import { ContactChips } from './ContactChips';
import { assignmentHeat } from './assignment';
import { WakeSuggestion } from './WakeSuggestion';
import type { SleepPlan, SleepRec } from './sleepmodel';
import type { WakeDoc, WakeFeedback, WakePrefs, WakeRecord } from './alarm';
import { Relays } from './Relays';
import { RestCheckin } from './RestCheckin';
import type { RestRec } from './restmodel';
import type { Card, CardFile, Entry, NexoStatus, Relay, TodayInfo } from './types';
import { HoldRing } from './HoldRing';
import { isQuiet } from './quiet';
import { bandOf, countdownText, dueText, meetingLink, minutesToStart, onTodayBoard, sortQueue, type Band, isGetReady } from './urgency';

// The map code loads after the first paint: neither draws anything until it is asked for or has something to say.
const late = <P extends object>(load: () => Promise<ComponentType<P>>) => lazy(() => load().then((C) => ({ default: C }), () => ({ default: (() => null) as ComponentType<P> })));
const Builds = late(() => import('./Builds').then((m) => m.default));
const DayAhead = late(() => import('./DayAhead').then((m) => m.DayAhead));
const TripWalk = late(() => import('./TripWalk').then((m) => m.TripWalk));
const Around = late(() => import('./Around').then((m) => m.Around));

interface Props {
  /** The whole messages of one card, for a row whose last message the list had to cut. */
  watchSaid?: ((id: string, on: (e: Entry[]) => void) => () => void) | undefined;
  cards: Card[];
  now: Date;
  fromCache: boolean;
  /** Open this assignment in Fude, with everything Nexo knows about it. */
  onFude?: ((card: Card) => void) | undefined;
  onDone: (card: Card) => void;
  /** A short press on a row's ring. Without it the press marks done. */
  onSeen?: ((card: Card) => void) | undefined;
  onLater: (card: Card) => void;
  /** Cards from an earlier day to tomorrow, in one tap with an undo. */
  onTomorrow?: ((cards: Card[]) => void) | undefined;
  onReady?: ((card: Card) => void) | undefined;
  onDiscard?: ((card: Card, reason: string) => void) | undefined;
  /** Send a suggested reply from the list, without opening the card (tc-trip-dojo-1219). */
  onQuickReply?: ((card: Card, text: string) => void) | undefined;
  /** Join the picked cards into one. Nothing is deleted: the originals are closed and point at the new card. */
  onJoin?: ((cards: Card[]) => void) | undefined;
  onCallNexo: (mail?: boolean) => void;
  /** Store which route he takes on a trip, and tick what he has packed. */
  onTripSelect?: ((card: Card, side: 'out' | 'back', id: string | null) => void) | undefined;
  onBring?: ((card: Card, index: number, got: boolean) => void) | undefined;
  /** Tick one line of a card's checklist from the Clipboard. Saved as the open card saves it when not given; the preview gives its own. */
  onItem?: ((card: Card, itemId: string, done: boolean) => void) | undefined;
  /** Where the Depart button asks and is answered. The preview gives its own. */
  depart?: DepartStore | undefined;
  onWake?: () => void;
  /** His cards finished today, for the count at the top. */
  finished?: Card[] | undefined;
  /** Cards he wrote on that Nexo has answered in the last two days, closed ones included, for News. */
  answered?: Asked[] | undefined;
  /** Live files of a card: the picture lives there. For the Clipboard. */
  watchPics?: ((cardId: string, on: (f: CardFile[]) => void) => () => void) | undefined;
  lane?: 'you' | 'nexo';
  /** Ids of cards that have a draft waiting, shown as a small envelope instead of a line of text. */
  withDraft?: Set<string>;
  /** Open cards whose last entry is his: what Nexo has to read and answer when called. */
  waiting?: number;
  nexo?: NexoStatus | null | undefined;
  info?: TodayInfo | null | undefined;
  relays?: Relay[];
  /** Answers he has pasted back, shown on Nexo's lane until it files them. */
  answeredRelays?: Relay[];
  onAnswerRelay?: (relay: Relay, text: string) => void;
  onCloseRelay?: (relay: Relay) => void;
  wake?: WakeDoc | null | undefined;
  onRecordWake?: ((date: string, rec: WakeRecord) => void) | undefined;
  onAnswerWake?: ((date: string, rec: WakeRecord, feedback: WakeFeedback, prefs: WakePrefs) => void) | undefined;
  sleep?: SleepRec[] | undefined;
  rest?: RestRec[] | undefined;
  onRateRest?: ((date: string, patch: { wellbeing?: number | null; performance?: number | null; activities?: Record<string, boolean>; note?: string }) => void) | undefined;
  sleepActions?: {
    onGoToBed: () => void; onUndoBed: (night: string) => void; onImUp: (night: string) => void;
    onRate: (night: string, rating: number | null, factors: Record<string, boolean | number>, note: string) => void;
    onEditTimes: (night: string, times: { bed?: [number, number]; wake?: [number, number] | null }) => void;
    onAddNight?: (night: string, bed: [number, number], wake: [number, number], rating: number | null, factors: Record<string, boolean | number>, note: string) => void;
    onPlan: (plan: SleepPlan) => void;
  } | undefined;
}

const saveItem: NonNullable<Props['onItem']> = (card, itemId, done) => {
  const uid = auth.currentUser?.uid;
  if (uid) void tickItem(uid, card, itemId, done);
};

const BAND_LABEL: Record<Band, string> = {
  alarm: 'Alarm', incoming: 'Incoming', assignment: 'Assignments', qa: 'Questions and answers', urgent: 'Urgent', overdue: 'Overdue', today: 'Today', progress: 'In progress', prep: 'Preparation', other: 'Later',
};
/** Today shows five groups. Nexo's own lane has no date rules of its own, so it also shows the rest. */
const HEALTH_LABEL = { ok: 'online', late: 'late', offline: 'OFFLINE', blocked: 'BLOCKED', asleep: 'asleep' } as const;
const YOU_BANDS: Band[] = ['alarm', 'incoming', 'assignment', 'qa', 'urgent', 'overdue', 'today', 'progress', 'prep'];
/** What needs him today, above the weather, the news and the study plan. What is under way or only coming up stays below them. */
const NOW_BANDS: Band[] = ['assignment', 'qa', 'urgent', 'overdue', 'today'];
const NEXO_BANDS: Band[] = [...YOU_BANDS, 'other'];

function CalendarIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="4" y="5" width="16" height="15" rx="3" /><path d="M4 10h16M9 3v4M15 3v4" />
    </svg>
  );
}

function PinIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 21s7-6 7-11a7 7 0 1 0-14 0c0 5 7 11 7 11z" /><circle cx="12" cy="10" r="2.5" />
    </svg>
  );
}

function MailIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" role="img">
      <title>Draft ready</title><rect x="3" y="5" width="18" height="14" rx="3" /><path d="m4 8 8 6 8-6" />
    </svg>
  );
}

const nobody: Card[] = [];
const nothing: Asked[] = [];

/**
 * What the card carries inside, in full, so it shows without opening it. His words on nmw9wmbfc03s:
 * "A simplified version shows up unless I open it", then "Yes it should show it". The earlier one-line
 * summary cut the bring list at three items and the checklist to a count. Display only: everything here
 * sits inside the row's button, so a tap still opens the row and nothing is ticked from the list.
 */
function PrepDetail({ card }: { card: Card }) {
  const plan = card.plan;
  const out = plan?.out;
  const back = plan?.back;
  const bring = carried(bringList(card));
  const items = (card.items ?? []).filter((i) => !i.deleted);
  const know = (plan?.know ?? []).filter((k) => k.trim());
  const side = (s: typeof out, from?: string, to?: string) =>
    `${s?.leave ?? '--:--'}${from ? ` ${from}` : ''} → ${s?.arrive ?? '--:--'}${to ? ` ${to}` : ''}`;
  const hasOut = !!(out?.leave || out?.arrive);
  const hasBack = !!(back?.leave || back?.arrive);
  if (!hasOut && !hasBack && bring.length === 0 && items.length === 0 && know.length === 0) return null;
  return (
    <span className="row-prep">
      {hasOut ? <span className="prep-line"><b>Go</b> {side(out, out?.from ?? plan?.from, out?.to ?? plan?.to)}</span> : null}
      {hasBack ? <span className="prep-line"><b>Back</b> {side(back ?? undefined, back?.from, back?.to)}</span> : null}
      {bring.length > 0 ? (
        <span className="prep-line"><b>{card.bringAs || 'Bring'}</b>{' '}
          {bring.map((b, i) => <span key={i} className={`prep-item${b.got ? ' got' : ''}`}>{b.got ? '✓ ' : ''}{b.t}</span>)}
        </span>
      ) : null}
      {items.length > 0 ? (
        <span className="prep-list">
          {items.map((it) => <span key={it.id} className={`prep-check${it.done ? ' got' : ''}`}><i aria-hidden="true">{it.done ? '☑' : '☐'}</i>{it.text}</span>)}
        </span>
      ) : null}
      {know.length > 0 ? <span className="prep-list">{know.map((k, i) => <span key={i} className="prep-know">{k}</span>)}</span> : null}
    </span>
  );
}

/** Where he is going, for a map: the plan's own link, else a search for the place it names. */
function tripMap(card: Card): string | null {
  const p = card.plan;
  if (p?.maps && /^https:\/\//.test(p.maps)) return p.maps;
  const to = p?.to ?? p?.out?.to ?? (p ? undefined : placeLabel(card));
  return to && onMap(to) ? placeUrl(to) : null;
}

/**
 * The trip happening today, drawn as an alarm. His words on nmxnv0db5ok0: "The current trip card should go to the very
 * top as if it was an alarm." It is the Now panel itself while it is the thing of the moment, and sits right under it for
 * the rest of the day. What to pack can be ticked here; the routes and what to know are one tap down.
 */
function TripAlarm({ card, cards, now, lead, onDone, onReady, onSelect, onBring, depart, children }: { card: Card; cards: Card[]; now: Date; lead: boolean; onDone: Props['onDone']; onReady?: Props['onReady']; onSelect?: Props['onTripSelect']; onBring?: Props['onBring']; depart?: DepartStore | undefined; children?: ReactNode }) {
  const items = bringList(card);
  const fold = useFold('trip');
  const { phase, text } = tripPhase(card, now);
  const way = phase === 'before' || phase === 'going' ? card.plan?.out : phase === 'there' || phase === 'back' ? card.plan?.back : null;
  const h = effective(way, way?.selected);
  const train = h?.steps.find((x) => x.kind === 'train');
  const leave = h?.start ?? way?.leave;
  const ride = firstRide(way, way?.selected);
  const arrive = h?.arrive ?? way?.arrive;
  // Once he is on the way there is no stop to be at and nothing to get ready for.
  const gone = phase === 'going' || phase === 'back';
  const map = tripMap(card);
  const title = tripTitle(card.title ?? card.id, phase);
  const actions = (
    <div className="ta-actions">
      {map ? <a className="chip-btn" href={map} target="_blank" rel="noopener noreferrer">Map</a> : null}
      {onReady && phase === 'before' ? <button type="button" className="chip-btn" onClick={() => onReady(card)}>Ready</button> : null}
      <button type="button" className="chip-btn" onClick={() => onDone(card)}>Trip finished</button>
    </div>
  );
  // What he always carries is on neither the list nor its count.
  const shown = carried(items);
  const bring = shown.length ? <div className="ticket"><BringList items={items} label={card.bringAs || 'Bring'} onTick={onBring ? (i, g) => onBring(card, i, g) : undefined} /></div> : null;
  // While something else is the thing of the moment the trip is only its times, with the rest one tap down. A trip that
  // is over and still open keeps its button in sight, since that is all it waits for.
  const full = lead || phase === 'open';
  const packed = `${card.bringAs || 'Bring'} ${shown.filter((b) => b.got).length} of ${shown.length}`;
  // One from an earlier day waits for one tap and nothing else, so it is two lines. Its routes and list stay on the card.
  if (!lead && tripDay(card, now) !== 'Trip today') return (
    <section className="trip-alarm ta-over" aria-label={tripDay(card, now)}>
      <div>
        <p className="ta-kick"><span>{tripDay(card, now)}</span></p>
        <h2 className="ta-title"><a href={`#/card/${card.id}`}>{title}</a></h2>
      </div>
      <button type="button" className="chip-btn" onClick={() => onDone(card)}>Finished</button>
    </section>
  );
  return (
    <section className={`trip-alarm${lead ? ' lead' : ''}`} aria-label={lead ? 'Now' : tripDay(card, now)}>
      <p className="ta-kick"><span>{tripDay(card, now)}</span><span className="ta-count" aria-live="polite">{text}</span></p>
      <h2 className="ta-title"><a href={`#/card/${card.id}`}>{title}</a></h2>
      {leave ? (
        <p className="ta-times num">
          {ride ? <span>{ride.word} {gone ? 'departed' : 'departs'} <b>{ride.at}</b></span> : <span>Leave <b>{leave}</b></span>}
          {!ride && h?.board ? <span>{/bus|shuttle|バス/i.test(train?.line ?? '') ? 'Bus' : 'Train'} <b>{h.board}</b>{train?.line ? ` ${train.line}` : ''}</span> : null}
          {arrive ? <span>Arrive <b>{arrive}</b></span> : null}
        </p>
      ) : null}
      {ride && !gone ? <p className="ta-stop">Be at the stop by <b className="num">{ride.by}</b>{ride.stop ? <span className="mut">{ride.stop}</span> : null}</p> : null}
      <Depart card={card} now={now} store={depart} />
      {full ? actions : null}
      {children}
      {lead ? bring : null}
      <ContactChips items={cardContacts(card)} />
      <details className="ta-more" {...fold}>
        <summary>{[lead || !shown.length ? '' : packed, card.plan ? 'Routes and what to know' : ''].filter(Boolean).join(', ') || 'More'}</summary>
        {full ? null : actions}
        {lead ? null : bring}
        {card.plan ? <TripTicket plan={card.plan} due={card.due} id={card.id} cards={cards} {...(onSelect ? { onSelect: (side: 'out' | 'back', id: string | null) => onSelect(card, side, id) } : {})} /> : null}
        <div className="ta-actions"><a className="chip-btn" href={`#/card/${card.id}`}>Open the card</a></div>
        {/* Last, because it arrives a moment later and must not push a button from under his finger. */}
        {fold.open ? <Suspense fallback={null}><TripWalk card={card} now={now} /></Suspense> : null}
      </details>
    </section>
  );
}

/** What comes after the thing of the moment, in one line. */
function AfterLine({ pick }: { pick: NowPick }) {
  const a = pick.after;
  if (!a) return pick.kind === 'todo' || pick.kind === 'clear' ? null : <p className="now-after mut">Nothing else at a set time today</p>;
  return <a className="now-after" href={`#/card/${a.card.id}`}><span className="mut">{pick.kind === 'clear' ? 'Next' : a.before ? 'Before that' : 'Then'}</span> <b className="num">{a.text}</b> <span className="now-then">{a.card.title ?? a.card.id}</span></a>;
}

/** Done today against what is left, as one thin line. Nothing to win: it only says where the day stands. */
function DayRail({ done, left }: { done: number; left: number }) {
  if (done + left === 0) return null;
  return <div className="day-rail" aria-hidden="true"><i style={{ width: `${(100 * done) / (done + left)}%` }} /></div>;
}

/** Drawn again only when its card, its minute or something said about it here changes: a tap beside it leaves it alone. */
const Row = memo(function Row({ watchSaid, onFude, card, now, onDone, onSeen, onLater, onTomorrow, onReady, onDiscard, onQuickReply, hasDraft, closeable = false, isNew: unseen, selecting, picked, onPick, lead = false }: { watchSaid?: Props['watchSaid']; onFude?: ((card: Card) => void) | undefined; card: Card; now: Date; onDone: Props['onDone']; onSeen?: Props['onSeen']; onLater: Props['onLater']; onTomorrow?: Props['onTomorrow']; onReady?: Props['onReady']; onDiscard?: Props['onDiscard']; onQuickReply?: Props['onQuickReply']; hasDraft: boolean; closeable?: boolean; /** Nexo wrote on it since he last opened it. */ isNew: boolean; selecting: boolean; picked: boolean; onPick: (card: Card) => void; /** The row inside the Now panel, whose line above it already says the time left. */ lead?: boolean }) {
  const [open, setOpen] = useState(false);
  const [why, setWhy] = useState(false);
  const wait = waitOf(card, now.getTime());
  const band = bandOf(card, now);
  const title = card.title ?? card.id;
  const quiet = isQuiet(card, now);
  const fresh = unseen && !quiet;
  const mins = band === 'incoming' ? minutesToStart(card, now) : null;
  const link = band === 'incoming' || lead ? meetingLink(card) : null;
  // Its lists are drawn under it as boxes to tick, so they are not also written in the row.
  const clipped = lead && clipsAt([card], now).shown.length > 0;
  const hol = holidayLine(card, now);
  const heat = band === 'assignment' ? assignmentHeat(card, now) : null;
  // Right marks it done (Done asks first when a draft is unsent, so the row stays), left picks another day.
  const swipe = useSwipe({ onRight: () => onDone(card), onLeft: () => onLater(card), leaves: !hasDraft, off: selecting });
  const approaching = !!heat && (heat.level === 'soon' || heat.level === 'critical' || heat.level === 'overdue');
  const tomorrow = onTomorrow && !selecting && canMoveTomorrow(card, now) ? <button type="button" className="chip-btn to-tomorrow" aria-label={`Move to tomorrow: ${title}`} onClick={() => onTomorrow([card])}>Tomorrow</button> : null;
  return (
    <li {...swipe} data-card={card.id} className={`row swipes band-${band}${ringClass(card)}${heat ? ` heat-${heat.level}` : ''}${approaching ? ' approaching' : ''}${fresh ? ' is-new' : ''}${quiet ? ' quiet' : ''}${picked ? ' picked' : ''}`}>
      <SwipeHints />
      {selecting
        ? <input type="checkbox" className="pickbox" checked={picked} aria-label={`Select: ${title}`} onChange={() => onPick(card)} />
        : <HoldRing title={title} onDone={() => onDone(card)} onSeen={onSeen ? () => onSeen(card) : undefined} />}
      <div className="row-body">
        <button className="row-main" aria-expanded={open} onClick={() => (selecting ? onPick(card) : setOpen(!open))}>
          {approaching && !lead ? <span className="deadline-kicker">{heat?.level === 'overdue' ? 'Overdue' : 'Due soon'}</span> : null}
          <span className="row-title">{fresh ? <i className="new-dot" aria-label="New message from Nexo" /> : null}{title}</span>
          <span className="row-meta">
            {cardTags(card).map((t) => <span key={t} className={`tagchip tag-${tagKey(t)}`}>{t}</span>)}
            {card.ready ? <span className="tagchip tag-progress">In progress</span> : null}
            {quiet ? <span className="tagchip">Seen</span> : null}
            {mins !== null && !lead ? <span className="countdown">{countdownText(mins)}</span> : null}
            {heat && !lead ? <span className={`heat-chip heat-${heat.level}${approaching ? ' big' : ''}`}>{heat.label}</span> : null}
            <span className="row-due"><CalendarIcon />{dueText(card, now)}</span>
            {card.for === 'nexo' ? <span className="draft-flag">{wait ? (wait.late ? 'Not answered yet' : `Usually answered by ${wait.at}`) : 'With Nexo'}</span> : null}
            {hasDraft ? <span className="draft-flag"><MailIcon />Draft</span> : null}
          </span>
          {card.ask && !quiet ? <span className="row-ask"><b>Nexo asks</b> {card.ask}</span> : null}
          {hol ? <span className="row-hol">{hol}</span> : null}
          <PrepDetail card={clipped ? { ...card, bring: [], items: [] } : card} />
          {card.last && !card.ask && !open && !lead && (card.entryCount ?? 0) >= 2 ? (
            <span className="row-last"><b>{card.last.by === 'eduardo' ? 'You' : 'Nexo'}</b> {oneLine(card.last.text)}</span>
          ) : null}
        </button>
        {/* Outside the button, so its links open and its text can be selected. */}
        {open && card.last ? <RowSaid card={card} watch={watchSaid} /> : null}
        {onFude && band === 'assignment' ? <button type="button" className="tool-chip fude-chip" onClick={() => onFude(card)}>Fude</button> : null}
        {link ? <a className="join-link" href={link} target="_blank" rel="noreferrer">Join</a> : null}
        {placeLabel(card) && !onMap(placeLabel(card) as string) ? <span className="pin"><PinIcon />{placeLabel(card)}</span> : null}
        {placeLabel(card) && onMap(placeLabel(card) as string) && placeLabel(card) !== link ? <a className="pin pin-link" href={placeUrl(placeLabel(card) as string)} target="_blank" rel="noreferrer" aria-label={`Open ${placeLabel(card)} in Google Maps`}><PinIcon />{placeLabel(card)}</a> : null}
        {open ? <ContactChips items={cardContacts(card)} /> : null}
        {lead && tomorrow ? <div className="row-actions">{tomorrow}</div> : null}
        {closeable ? (
          <div className="row-actions">
            <span className="mut">Nothing is owed on this.</span>
            <button className="chip-btn" onClick={() => onDone(card)}>Mark done</button>
          </div>
        ) : null}
        {open && onQuickReply ? <RowAnswers card={card} onSend={(t) => { setOpen(false); onQuickReply(card, t); }} /> : null}
        {open && onQuickReply ? <RowReply id={card.id} title={title} onSend={(t) => { setOpen(false); onQuickReply(card, t); }} /> : null}
        {open ? (
          <div className="row-actions">
            <a className="chip-btn link" href={`#/card/${card.id}`}>Open</a>
            <button className="chip-btn" onClick={() => onLater(card)}>Later</button>
            {onReady ? <button className="chip-btn" onClick={() => { setOpen(false); onReady(card); }}>{card.ready ? 'Not ready' : 'Ready'}</button> : null}
            {onDiscard ? <button className="chip-btn" aria-expanded={why} onClick={() => setWhy(!why)}>Discard</button> : null}
          </div>
        ) : null}
        {open && why && onDiscard ? (
          <div className="row-actions" role="group" aria-label="Why discard it">
            <span className="mut">Why?</span>
            {DISCARD_REASONS.map((r) => <button key={r} className="chip-btn" onClick={() => onDiscard(card, r)}>{r}</button>)}
          </div>
        ) : null}
      </div>
      {lead ? null : tomorrow}
    </li>
  );
});

/** Straight to the news, which is under his tasks. */
function toNews() {
  document.querySelector('.news')?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
}

/** One button for the whole group, once there are two that can move. */
function AllTomorrow({ cards, onTomorrow }: { cards: Card[]; onTomorrow: (cards: Card[]) => void }) {
  return cards.length > 1 ? <button type="button" className="chip-btn small all-tomorrow" onClick={() => onTomorrow(cards)}>Move all to tomorrow</button> : null;
}

const dateKey = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function todayHoliday(cards: Card[], now: Date): Card | undefined {
  const k = dateKey(now);
  return cards.find((c) => c.type === 'HOLIDAY' && (c.due ?? '').slice(0, 10) === k);
}

export function Today({ watchSaid, onFude, cards, now, fromCache, onTripSelect, onBring, depart, onItem = saveItem, onDone, onSeen, onLater, onTomorrow, onReady, onDiscard, onQuickReply, onJoin, onCallNexo, onWake = () => {}, lane = 'you', withDraft, waiting = 0, nexo, info, relays = [], answeredRelays = [], onAnswerRelay = () => {}, onCloseRelay = () => {}, wake, onRecordWake, onAnswerWake, sleep, sleepActions, rest, onRateRest, watchPics, finished = nobody, answered = nothing }: Props) {
  const you = lane === 'you';
  const unread = notRead(cards, fromCache);
  // A trip's panel stays up through the trip even after he replies on it and it becomes Nexo's move (nmxvituy9jtc).
  // A trip he marked Ready leaves the top and is an ordinary row under In progress (nmy18t6vdwl0).
  const running = you ? currentTrip(cards.filter((c) => !c.ready), now) : undefined;
  const board = cards.filter((c) => (you ? onTodayBoard(c, now) : c.for === lane && !isHis(c)));
  const nowIs = you ? nowAt(board.filter((c) => !(c.ready && isTrip(c))), now, running) : null;
  const leadCard = nowIs?.card;
  const leadTrip = leadCard && isTrip(leadCard) ? leadCard : undefined;
  const trip = leadTrip ?? running;
  // What the Now panel shows is taken out of the lists below, so nothing is on the screen twice.
  const all = sortQueue(board.filter((c) => c.id !== trip?.id), now);
  const [seen, setSeen] = useState(seenTimes);
  const [opened, setOpened] = useState(seenStore);
  useEffect(() => { const on = (e: Event) => { setOpened(seenStore()); if ((e as CustomEvent).detail === 'remote') setSeen(seenTimes()); }; window.addEventListener(SEEN_EVENT, on); return () => window.removeEventListener(SEEN_EVENT, on); }, []);
  const news = you ? newsOf(cards, answered, seen, now).filter((c) => c.id !== leadCard?.id && c.id !== trip?.id) : [];
  const inNews = new Set(news.map((c) => c.id));
  const building = you ? buildsNow(nexo?.builds, opened.seen, inNews) : [];
  const mine = all.filter((c) => c.id !== leadCard?.id && !inNews.has(c.id));
  const wanted = lane === 'you' ? YOU_BANDS : NEXO_BANDS;
  // Alarms sit directly under the title, above the panels, so nothing is above them: a mail from his supervisor
  // (2026-12-06), then whatever is about to start (2026-12-10).
  const isAlarm = (b: Band) => b === 'alarm' || b === 'incoming';
  const alarms = you ? mine.filter((c) => isAlarm(bandOf(c, now))) : [];
  const groups = wanted.filter((b) => !isAlarm(b) || lane !== 'you').flatMap((b): { key: string; band: Band; label: string; items: Card[] }[] => {
    const items = mine.filter((c) => bandOf(c, now) === b);
    if (b !== 'prep') return [{ key: b as string, band: b, label: BAND_LABEL[b], items }];
    // Preparation in two levels: what to get ready now, then the rest of what is coming.
    return [
      { key: 'ready', band: b, label: 'Get ready', items: items.filter((c) => isGetReady(c, now)) },
      { key: 'later-prep', band: b, label: 'Coming up', items: items.filter((c) => !isGetReady(c, now)) },
    ];
  }).filter((g) => g.items.length > 0);
  const [calledAt, setCalledAt] = useState(0);
  const [mail, setMail] = useState(() => { try { return localStorage.getItem('nexo.callMail') === '1'; } catch { return false; } });
  const toggleMail = (v: boolean) => { setMail(v); try { localStorage.setItem('nexo.callMail', v ? '1' : '0'); } catch { /* private mode */ } };
  const press = () => { setCalledAt(Date.now()); onCallNexo(mail); };
  const titles = new Map(cards.map((c) => [c.id, c.title ?? c.id]));
  const sections = lane === 'nexo' ? SECTION_ORDER.map((k) => ({ key: k, items: mine.filter((c) => nexoSection(c, now) === k) })).filter((g) => g.items.length > 0) : [];
  const count = lane === 'nexo' ? mine.length : all.length;
  const waits = you ? waitSummary(cards, now.getTime()) : null;
  const today = dayCount(trip && !board.includes(trip) ? [...board, trip] : board, finished, now);
  const stamp = now.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).toUpperCase();
  const holiday = lane === 'you' ? todayHoliday(cards, now) : undefined;
  const [selecting, setSelecting] = useState(false);
  const [picks, setPicks] = useState<string[]>([]);
  const togglePick = useCallback((c: Card) => setPicks((p) => (p.includes(c.id) ? p.filter((x) => x !== c.id) : [...p, c.id])), []);
  // A row's time moves with the minute and not with every change elsewhere. A card that has just changed starts from the
  // moment it did, so nothing on it is ever ahead of its own clock.
  const minute = useRef(now);
  if (Math.floor(now.getTime() / 60_000) !== Math.floor(minute.current.getTime() / 60_000)) minute.current = now;
  const times = useRef(new WeakMap<Card, Date>());
  const timeOf = (c: Card): Date => {
    const had = times.current.get(c);
    if (had && had >= minute.current && had <= now) return had;
    const at = had ? minute.current : now;
    times.current.set(c, at);
    return at;
  };
  const row = (c: Card, more: { lead?: boolean; closeable?: boolean } = {}) => <Row key={c.id} watchSaid={watchSaid} onFude={onFude} card={c} now={timeOf(c)} onDone={onDone} onSeen={onSeen} onLater={onLater} onTomorrow={you ? onTomorrow : undefined} onReady={onReady} onDiscard={onDiscard} onQuickReply={onQuickReply} hasDraft={withDraft?.has(c.id) ?? false} isNew={isNew(c, opened)} selecting={selecting} picked={picks.includes(c.id)} onPick={togglePick} {...more} />;
  const stopSelecting = () => { setSelecting(false); setPicks([]); };
  const listOf = (gs: typeof groups) => (gs.length === 0 ? null : (
    <div className="panel">
      {gs.map((g) => (
        <section key={g.key}>
          <h2 className={`band-title band-${g.key === 'later-prep' ? 'other' : g.band}`}>{g.label} <span>{g.items.length}</span>{g.band === 'overdue' && onTomorrow && !selecting ? <AllTomorrow cards={g.items.filter((c) => canMoveTomorrow(c, now))} onTomorrow={onTomorrow} /> : null}</h2>
          <ul className="rows">{g.items.map((c) => row(c))}</ul>
        </section>
      ))}
    </div>
  ));
  const hidden = you ? mine.filter((c) => bandOf(c, now) === 'other').length : 0;

  return (
    <main className={you ? 'screen has-fab' : 'screen'}>
      <header className="top top-wrap">
        <span className="kicker">{stamp}{unread ? '' : <> · {you ? `${today.done ? `${today.done} DONE, ` : ''}${today.left} LEFT` : `${count} WITH NEXO`}</>}{nexo?.health && nexo.health.state !== 'asleep' ? (nexo.health.state === 'ok'
          ? <i className="health-dot" role="img" aria-label="Nexo is online" title="Nexo is online" />
          : <span className={`health health-${nexo.health.state}`} title={nexo.health.note || undefined}> · {HEALTH_LABEL[nexo.health.state]}</span>) : null}</span>
        <div className="title-line"><h1>{lane === 'you' ? 'Today' : 'Nexo'}</h1>{news.length ? <button type="button" className="news-jump" onClick={toNews}>{news.length} news</button> : null}</div>
        <div className="top-tools">
          {onJoin && count > 1 && !selecting ? <button className="chip-btn small sel-btn" onClick={() => setSelecting(true)}>Select</button> : null}
          <FindButton />
        </div>
        <div className="deck">
          <div className={`call-split${mail ? ' mail-on' : ''}`}>
            <button className="call" onClick={press}
              aria-label={waiting > 0 ? `Call Nexo, ${waiting} ${waiting === 1 ? 'card' : 'cards'} to revise` : 'Call Nexo'}>
              <svg className="reactor" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
                <circle cx="12" cy="12" r="10" strokeDasharray="3 2.4" className={`reactor-ring${nexo?.phase === 'working' || nexo?.phase === 'queued' ? ' turning' : calledAt ? ' once' : ''}`} key={calledAt} /><circle cx="12" cy="12" r="6.2" /><circle cx="12" cy="12" r="2.4" fill="currentColor" />
              </svg>
              <span className="call-label">Call Nexo</span>
              {waiting > 0 ? <span className="call-count" aria-hidden="true">{waiting}</span> : null}
            </button>
            <button className="mail-seg" type="button" aria-pressed={mail} aria-label="Also check my mail" title="Also check my mail" onClick={() => toggleMail(!mail)}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3" /><path d="m4 8 8 6 8-6" /></svg>
              <span className="mail-tag">{mail ? 'ON' : 'MAIL'}</span>
            </button>
          </div>
          <a className="chat-btn" href="#/chat" aria-label="Live chat with Nexo">
            <span className={`live-dot${nexo?.health && nexo.health.state !== 'ok' ? ' off' : ''}`} aria-hidden="true" />
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z" /></svg>
            Live chat
          </a>
        </div>
        {you ? <DayRail {...today} /> : null}
      </header>
      {/* The thing of the moment goes under the date and title, not above them. His words on nmxt2hi0hier: "they appear all
          the way up even above the date and the heading; that shouldn't happen." */}
      {nowIs && leadTrip ? (
        <TripAlarm card={leadTrip} cards={cards} now={now} lead onDone={onDone} onReady={onReady} onSelect={onTripSelect} onBring={onBring} depart={depart}>
          <Clipboard bare cards={[{ ...leadTrip, bring: [] }]} now={now} watchPics={watchPics} onItem={onItem} onBring={onBring} />
          <AfterLine pick={nowIs} />
        </TripAlarm>
      ) : nowIs ? (
        <section className={`now now-${nowIs.kind}`} aria-label="Now">
          <p className="now-kick"><span>{unread ? 'Today' : nowIs.label}</span>{nowIs.when ? <span className="now-when num">{nowIs.when}</span> : null}</p>
          {leadCard ? (
            <>
              <ul className="rows">{row(leadCard, { lead: true })}</ul>
              <Clipboard bare cards={[leadCard]} now={now} watchPics={watchPics} onItem={onItem} onBring={onBring} />
            </>
          ) : unread ? <CardsComing /> : <p className="now-none">{mine.length ? 'Nothing left for today' : 'Nothing needs you'}</p>}
          <AfterLine pick={nowIs} />
        </section>
      ) : null}
      {trip && !leadTrip ? <TripAlarm card={trip} cards={cards} now={now} lead={false} onDone={onDone} onReady={onReady} onSelect={onTripSelect} onBring={onBring} depart={depart} /> : null}
      {alarms.length > 0 ? (
        <section className="panel alarm-panel" aria-label="Alarm">
          <h2 className="band-title band-alarm">{BAND_LABEL.alarm} <span>{alarms.length}</span></h2>
          <ul className="rows">{alarms.map((c) => row(c))}</ul>
        </section>
      ) : null}
      {/* nmxyp0oln1rs: the barcode, codes and links of what is about to happen, above everything that is only to be read. */}
      {/* The Now panel holds its own card's, and the trip under way has its bring list in the ticket above. */}
      {you ? <Clipboard cards={cards.filter((c) => c.id !== leadCard?.id).map((c) => (c.id === trip?.id ? { ...c, bring: [] } : c))} now={now} watchPics={watchPics} onItem={onItem} onBring={onBring} /> : null}
      {nexo?.sleepUntil && Date.parse(nexo.sleepUntil) > now.getTime() ? (
        <section className="nexo-panel asleep" aria-live="polite">
          <p className="np-head">Nexo is asleep until {untilLabel(new Date(nexo.sleepUntil), now)}</p>
          <p className="np-sub">It makes no calls while asleep. Mail checks and the nightly check-in are skipped, not queued.</p>
          <button className="copy-main alt" onClick={onWake}>Wake Nexo</button>
        </section>
      ) : null}
      <NexoPanel status={nexo} calledAt={calledAt} titles={titles} />
      {you ? <TodayStrip part="alerts" info={info} now={now} cards={cards} /> : null}
      {/* What he has to do comes before what is only to be read, so it starts on the first screen. */}
      {you ? listOf(groups.filter((g) => NOW_BANDS.includes(g.band))) : null}
      {you ? (
        <TodayStrip part="fold" info={info} now={now} cards={cards}>
          <Suspense fallback={null}><DayAhead cards={cards} info={info} now={now} /></Suspense>
        </TodayStrip>
      ) : null}
      {building.length ? <Suspense fallback={null}><Builds items={building} now={now} /></Suspense> : null}
      <News items={news} now={now} onSeen={(cs) => { cs.forEach((c) => markSeen(c.id)); setSeen(seenTimes()); }} />
      {you && !unread ? <WakeSuggestion cards={cards} now={now} wake={wake} onRecord={onRecordWake} onAnswer={onAnswerWake} sleep={sleep} onGoToBed={sleepActions?.onGoToBed} onUndoBed={sleepActions?.onUndoBed} onImUp={sleepActions?.onImUp} onRate={sleepActions?.onRate} onEditTimes={sleepActions?.onEditTimes} onAddNight={sleepActions?.onAddNight} onPlan={sleepActions?.onPlan} /> : null}
      {you && rest && onRateRest ? <RestCheckin recs={rest} now={now} onRate={onRateRest} /> : null}
      {you ? <StudyBlock cards={cards} /> : null}
      {you ? <Relays relays={relays} onAnswer={onAnswerRelay} onClose={onCloseRelay} /> : <Relays mode="answered" relays={answeredRelays} onAnswer={onAnswerRelay} onClose={onCloseRelay} />}
      {holiday && !info ? <p className="holiday">{holiday.title ?? 'Holiday today'}</p> : null}
      {fromCache && !unread ? <p className="notice">Showing saved data. Waiting for the network.</p> : null}
      {lane === 'nexo' && sections.length > 0 ? (
        <div className="panel">
          {sections.map((g) => (
            <section key={g.key}>
              <h2 className={`band-title sec-${g.key}`}>{SECTION_LABEL[g.key]} <span>{g.items.length}</span></h2>
              <ul className="rows">{g.items.map((c) => row(c, { closeable: g.key === 'close' }))}</ul>
            </section>
          ))}
        </div>
      ) : lane === 'nexo' ? <p className="empty">Nexo has nothing open.</p> : listOf(groups.filter((g) => !NOW_BANDS.includes(g.band)))}
      {selecting ? (
        <div className="join-bar" role="group" aria-label="Join cards">
          <span>{picks.length === 0 ? 'Tick two or more cards that are one request' : `${picks.length} selected`}</span>
          <button className="copy-main alt" disabled={picks.length < 2} onClick={() => { onJoin?.(all.filter((c) => picks.includes(c.id))); stopSelecting(); }}>Join {picks.length >= 2 ? picks.length : ''}</button>
          <button className="chip-btn" onClick={stopSelecting}>Cancel</button>
        </div>
      ) : null}
      {waits ? <a className="more-link" href="#/nexo">{waits}</a> : null}
      {hidden > 0 ? <a className="more-link" href="#/upcoming">{hidden} more in Upcoming</a> : null}
      {/* Card nmw9woh8bpsx: closest combini, station, toilet, pharmacy, and ideas for a walk. Nothing runs until pressed. */}
      {you ? <Suspense fallback={<div className="around" />}><Around cards={cards} info={info} now={now} /></Suspense> : null}
    </main>
  );
}
