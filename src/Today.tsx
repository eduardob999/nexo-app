import { DISCARD_REASONS, tickItem } from './cards.ts';
import { auth } from './firebase';
import { useState } from 'react';
import { cardTags, holidayLine, placeLabel, placeUrl, ringClass, tagKey } from './cardmeta';
import { isHis, nexoSection, SECTION_LABEL, SECTION_ORDER } from './nexo';
import { NexoPanel } from './NexoPanel';
import { Nearby } from './Nearby';
import { Clipboard } from './Clipboard';
import { isNewCard } from './seen';
import { untilLabel } from './sleep';
import { FindButton } from './find/FindButton';
import { MoveTitle } from './ui/Move';
import { useSwipe } from './ui/swipe';
import { SwipeHints } from './ui/SwipeHints';
import { TodayStrip } from './TodayStrip';
import { BringList, TripTicket } from './TripTicket';
import { TripWalk } from './TripWalk';
import { bringList, currentTrip } from './trips';
import { effective } from './tripOptions';
import { cardContacts } from './contacts';
import { ContactChips } from './ContactChips';
import { SunArc } from './sky/SunArc';
import { assignmentHeat } from './assignment';
import { WakeSuggestion } from './WakeSuggestion';
import { suggestedReplies } from './suggest';
import type { SleepPlan, SleepRec } from './sleepmodel';
import type { WakeDoc, WakeFeedback, WakePrefs, WakeRecord } from './alarm';
import { Relays } from './Relays';
import { RestCheckin } from './RestCheckin';
import type { RestRec } from './restmodel';
import type { Card, CardFile, NexoStatus, Relay, TodayInfo } from './types';
import { bandOf, countdownText, dueText, meetingLink, minutesToStart, onTodayBoard, sortQueue, type Band, isGetReady } from './urgency';

interface Props {
  cards: Card[];
  now: Date;
  fromCache: boolean;
  /** Open this assignment in Fude, with everything Nexo knows about it. */
  onFude?: ((card: Card) => void) | undefined;
  onDone: (card: Card) => void;
  onLater: (card: Card) => void;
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
  onWake?: () => void;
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

type PickProps = { selecting: boolean; picked: boolean; onPick: (card: Card) => void };
const NOPICK: PickProps = { selecting: false, picked: false, onPick: () => {} };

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
  const bring = bringList(card);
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

const clock = (now: Date, hhmm: string | undefined): number => {
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm ?? '');
  return m ? new Date(now.getFullYear(), now.getMonth(), now.getDate(), Number(m[1]), Number(m[2])).getTime() : Number.NaN;
};

/** What the alarm says about the trip right now: how long until he has to start moving, or that he is on the way. */
export function tripCountdown(card: Card, now: Date): string {
  const out = effective(card.plan?.out, card.plan?.out?.selected);
  const start = clock(now, out?.start ?? card.plan?.out?.leave) || (card.due ? Date.parse(card.due) : Number.NaN);
  const arrive = clock(now, out?.arrive ?? card.plan?.out?.arrive);
  const back = effective(card.plan?.back ?? undefined, card.plan?.back?.selected);
  const t = now.getTime();
  if (!Number.isNaN(start) && t < start) {
    const m = Math.round((start - t) / 60000);
    return m <= 0 ? 'Leave now' : m < 60 ? `Leave in ${m} min` : `Leave in ${Math.floor(m / 60)} h ${m % 60} min`;
  }
  if (!Number.isNaN(arrive) && t < arrive) return `On the way · arrive ${out?.arrive ?? card.plan?.out?.arrive}`;
  const backStart = clock(now, back?.start ?? card.plan?.back?.leave);
  if (!Number.isNaN(backStart) && t < backStart) return `Way back ${back?.start ?? card.plan?.back?.leave}`;
  return 'Not marked finished';
}

/**
 * The trip happening today, first under the date and title on Today and drawn as an alarm. His words on nmxnv0db5ok0: "The current
 * trip card should go to the very top as if it was an alarm." The route grid and the bring list work here directly.
 */
function TripAlarm({ card, now, onDone, onSelect, onBring }: { card: Card; now: Date; onDone: Props['onDone']; onSelect?: Props['onTripSelect']; onBring?: Props['onBring'] }) {
  const items = bringList(card);
  return (
    <section className="trip-alarm" aria-label="Trip now">
      <p className="ta-kick"><span>Trip today</span><span className="ta-count" aria-live="polite">{tripCountdown(card, now)}</span></p>
      <h2 className="ta-title">{card.title ?? card.id}</h2>
      {card.plan ? <TripTicket plan={card.plan} {...(onSelect ? { onSelect: (side: 'out' | 'back', id: string | null) => onSelect(card, side, id) } : {})} /> : null}
      {items.length ? <div className="ticket"><BringList items={items} label={card.bringAs || 'Bring'} onTick={onBring ? (i, g) => onBring(card, i, g) : undefined} /></div> : null}
      <ContactChips items={cardContacts(card)} />
      <div className="ta-actions"><button type="button" className="chip-btn" onClick={() => onDone(card)}>Trip finished</button><a className="chip-btn" href={`#/card/${card.id}`}>Open the card</a></div>
      {/* Last, because it arrives a moment later and must not push a button from under his finger. */}
      <TripWalk card={card} now={now} />
    </section>
  );
}

function Row({ onFude, card, now, onDone, onLater, onReady, onDiscard, onQuickReply, hasDraft, closeable = false, pick = NOPICK }: { onFude?: ((card: Card) => void) | undefined; card: Card; now: Date; onDone: Props['onDone']; onLater: Props['onLater']; onReady?: Props['onReady']; onDiscard?: Props['onDiscard']; onQuickReply?: Props['onQuickReply']; hasDraft: boolean; closeable?: boolean; pick?: PickProps }) {
  const [open, setOpen] = useState(false);
  const [why, setWhy] = useState(false);
  const band = bandOf(card, now);
  const title = card.title ?? card.id;
  const mins = band === 'incoming' ? minutesToStart(card, now) : null;
  const link = band === 'incoming' ? meetingLink(card) : null;
  const hol = holidayLine(card, now);
  const heat = band === 'assignment' ? assignmentHeat(card, now) : null;
  // Right marks it done (Done asks first when a draft is unsent, so the row stays), left picks another day.
  const swipe = useSwipe({ onRight: () => onDone(card), onLeft: () => onLater(card), leaves: !hasDraft, off: pick.selecting });
  const approaching = !!heat && (heat.level === 'soon' || heat.level === 'critical' || heat.level === 'overdue');
  return (
    <li {...swipe} className={`row swipes band-${band}${ringClass(card)}${heat ? ` heat-${heat.level}` : ''}${approaching ? ' approaching' : ''}${isNewCard(card) ? ' is-new' : ''}${pick.picked ? ' picked' : ''}`}>
      <SwipeHints />
      {pick.selecting
        ? <input type="checkbox" className="pickbox" checked={pick.picked} aria-label={`Select: ${title}`} onChange={() => pick.onPick(card)} />
        : <button className="ring" aria-label={`Mark done: ${title}`} onClick={() => onDone(card)} />}
      <div className="row-body">
        <button className="row-main" aria-expanded={open} onClick={() => (pick.selecting ? pick.onPick(card) : setOpen(!open))}>
          {approaching ? <span className="deadline-kicker">{heat?.level === 'overdue' ? 'Overdue' : 'Due soon'}</span> : null}
          <MoveTitle id={card.id}><span className="row-title">{isNewCard(card) ? <i className="new-dot" aria-label="New message from Nexo" /> : null}{title}</span></MoveTitle>
          <span className="row-meta">
            {cardTags(card).map((t) => <span key={t} className={`tagchip tag-${tagKey(t)}`}>{t}</span>)}
            {card.ready ? <span className="tagchip tag-progress">In progress</span> : null}
            {mins !== null ? <span className="countdown">{countdownText(mins)}</span> : null}
            {heat ? <span className={`heat-chip heat-${heat.level}${approaching ? ' big' : ''}`}>{heat.label}</span> : null}
            <CalendarIcon />{dueText(card, now)}
            {card.for === 'nexo' ? <span className="draft-flag">With Nexo</span> : null}
            {hasDraft ? <span className="draft-flag"><MailIcon />Draft</span> : null}
          </span>
          {card.ask ? <span className="row-ask"><b>Nexo asks</b> {card.ask}</span> : null}
          {hol ? <span className="row-hol">{hol}</span> : null}
          <PrepDetail card={card} />
          {card.last && !card.ask && (open || (card.entryCount ?? 0) >= 2) ? (
            <span className="row-last"><b>{card.last.by === 'eduardo' ? 'You' : 'Nexo'}</b> {card.last.text}</span>
          ) : null}
        </button>
        {onFude && band === 'assignment' ? <button type="button" className="tool-chip fude-chip" onClick={() => onFude(card)}>Fude</button> : null}
        {link ? <a className="join-link" href={link} target="_blank" rel="noreferrer">Join</a> : null}
        {placeLabel(card) && placeLabel(card) !== link ? <a className="pin pin-link" href={placeUrl(placeLabel(card) as string)} target="_blank" rel="noreferrer" aria-label={`Open ${placeLabel(card)} in Google Maps`}><PinIcon />{placeLabel(card)}</a> : null}
        {open ? <ContactChips items={cardContacts(card)} /> : null}
        {closeable ? (
          <div className="row-actions">
            <span className="mut">Nothing is owed on this.</span>
            <button className="chip-btn" onClick={() => onDone(card)}>Mark done</button>
          </div>
        ) : null}
        {/* "context based suggested responses to cards that appear upon clicking the card but without having to open the
            card" (tc-trip-dojo-1219). The first tap already expands the row; Open below stays the way into the card. */}
        {open && onQuickReply ? (() => {
          const qs = suggestedReplies(card);
          return qs.length > 0 ? (
            <div className="row-replies" role="group" aria-label="Suggested replies">
              {qs.map((q) => <button key={q} type="button" className="qchip" onClick={() => { setOpen(false); onQuickReply(card, q); }}>{q}</button>)}
            </div>
          ) : null;
        })() : null}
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
    </li>
  );
}

function todayHoliday(cards: Card[], now: Date): Card | undefined {
  const k = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return cards.find((c) => c.type === 'HOLIDAY' && (c.due ?? '').slice(0, 10) === k);
}

export function Today({ onFude, cards, now, fromCache, onTripSelect, onBring, onItem = saveItem, onDone, onLater, onReady, onDiscard, onQuickReply, onJoin, onCallNexo, onWake = () => {}, lane = 'you', withDraft, waiting = 0, nexo, info, relays = [], answeredRelays = [], onAnswerRelay = () => {}, onCloseRelay = () => {}, wake, onRecordWake, onAnswerWake, sleep, sleepActions, rest, onRateRest, watchPics }: Props) {
  // A trip's panel stays up through the trip even after he replies on it and it becomes Nexo's move (nmxvituy9jtc).
  const trip = lane === 'you' ? currentTrip(cards, now) : undefined;
  const mine = sortQueue(cards.filter((c) => c.id !== trip?.id && (lane === 'you' ? onTodayBoard(c, now) : c.for === lane && !isHis(c))), now);
  const wanted = lane === 'you' ? YOU_BANDS : NEXO_BANDS;
  // Alarms sit directly under the title, above the panels, so nothing is above them: a mail from his supervisor
  // (2026-12-06), then whatever is about to start (2026-12-10).
  const isAlarm = (b: Band) => b === 'alarm' || b === 'incoming';
  const alarms = lane === 'you' ? mine.filter((c) => isAlarm(bandOf(c, now))) : [];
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
  const count = lane === 'nexo' ? mine.length : groups.reduce((n, g) => n + g.items.length, 0) + alarms.length + (trip ? 1 : 0);
  const stamp = now.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).toUpperCase();
  const holiday = lane === 'you' ? todayHoliday(cards, now) : undefined;
  const [selecting, setSelecting] = useState(false);
  const [picks, setPicks] = useState<string[]>([]);
  const togglePick = (c: Card) => setPicks((p) => (p.includes(c.id) ? p.filter((x) => x !== c.id) : [...p, c.id]));
  const pickFor = (c: Card): PickProps => ({ selecting, picked: picks.includes(c.id), onPick: togglePick });
  const stopSelecting = () => { setSelecting(false); setPicks([]); };
  const hidden = lane === 'you' ? mine.filter((c) => bandOf(c, now) === 'other').length : 0;

  return (
    <main className="screen">
      <header className="top top-wrap">
        <span className="kicker">{stamp} · {count} {lane === 'you' ? 'LEFT' : 'WITH NEXO'}{nexo?.health && nexo.health.state !== 'asleep' ? (nexo.health.state === 'ok'
          ? <i className="health-dot" role="img" aria-label="Nexo is online" title="Nexo is online" />
          : <span className={`health health-${nexo.health.state}`} title={nexo.health.note || undefined}> · {HEALTH_LABEL[nexo.health.state]}</span>) : null}</span>
        <h1>{lane === 'you' ? 'Today' : 'Nexo'}</h1>
        <div className="top-tools">
          {onJoin && count > 1 && !selecting ? <button className="chip-btn small sel-btn" onClick={() => setSelecting(true)}>Select</button> : null}
          <FindButton />
        </div>
        <div className="deck">
          <div className={`call-split${mail ? ' mail-on' : ''}`}>
            <button className="call" onClick={press}
              aria-label={waiting > 0 ? `Call Nexo, ${waiting} ${waiting === 1 ? 'card' : 'cards'} to revise` : 'Call Nexo'}>
              <svg className="reactor" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
                <circle cx="12" cy="12" r="10" strokeDasharray="3 2.4" className="reactor-ring" /><circle cx="12" cy="12" r="6.2" /><circle cx="12" cy="12" r="2.4" fill="currentColor" />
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
      </header>
      {/* The trip alarm goes under the date and title, not above them. His words on nmxt2hi0hier: "they appear all the
          way up even above the date and the heading; that shouldn't happen." It is still the first thing after the header. */}
      {trip ? <TripAlarm card={trip} now={now} onDone={onDone} onSelect={onTripSelect} onBring={onBring} /> : null}
      {alarms.length > 0 ? (
        <section className="panel alarm-panel" aria-label="Alarm">
          <h2 className="band-title band-alarm">{BAND_LABEL.alarm} <span>{alarms.length}</span></h2>
          <ul className="rows">
            {alarms.map((c) => <Row key={c.id} onFude={onFude} card={c} now={now} onDone={onDone} onLater={onLater} onReady={onReady} onDiscard={onDiscard} onQuickReply={onQuickReply} hasDraft={withDraft?.has(c.id) ?? false} pick={pickFor(c)} />)}
          </ul>
        </section>
      ) : null}
      {/* nmxyp0oln1rs: the barcode, codes and links of what is about to happen, above everything that is only to be read. */}
      {/* The trip under way has its bring list in the ticket above, so the Clipboard leaves that one list out. */}
      {lane === 'you' ? <Clipboard cards={trip ? cards.map((c) => (c.id === trip.id ? { ...c, bring: [] } : c)) : cards} now={now} watchPics={watchPics} onItem={onItem} onBring={onBring} /> : null}
      {nexo?.sleepUntil && Date.parse(nexo.sleepUntil) > now.getTime() ? (
        <section className="nexo-panel asleep" aria-live="polite">
          <p className="np-head">Nexo is asleep until {untilLabel(new Date(nexo.sleepUntil), now)}</p>
          <p className="np-sub">It makes no calls while asleep. Mail checks and the nightly check-in are skipped, not queued.</p>
          <button className="copy-main alt" onClick={onWake}>Wake Nexo</button>
        </section>
      ) : null}
      <NexoPanel status={nexo} calledAt={calledAt} titles={titles} />
      {lane === 'you' ? <Relays relays={relays} onAnswer={onAnswerRelay} onClose={onCloseRelay} /> : <Relays mode="answered" relays={answeredRelays} onAnswer={onAnswerRelay} onClose={onCloseRelay} />}
      {lane === 'you' ? <TodayStrip info={info} now={now} cards={cards} /> : null}
      {lane === 'you' ? <SunArc now={now.getTime()} next={nextTimed(cards, now.getTime())} /> : null}
      {lane === 'you' ? <WakeSuggestion cards={cards} now={now} wake={wake} onRecord={onRecordWake} onAnswer={onAnswerWake} sleep={sleep} onGoToBed={sleepActions?.onGoToBed} onUndoBed={sleepActions?.onUndoBed} onImUp={sleepActions?.onImUp} onRate={sleepActions?.onRate} onEditTimes={sleepActions?.onEditTimes} onAddNight={sleepActions?.onAddNight} onPlan={sleepActions?.onPlan} /> : null}
      {lane === 'you' && rest && onRateRest ? <RestCheckin recs={rest} now={now} onRate={onRateRest} /> : null}
      {/* Card nmw9woh8bpsx: closest combini, station, toilet, pharmacy. Its own button, nothing runs until pressed. */}
      {lane === 'you' ? <Nearby /> : null}
      {holiday && !info ? <p className="holiday">{holiday.title ?? 'Holiday today'}</p> : null}
      {fromCache ? <p className="notice">Showing saved data. Waiting for the network. {(window as unknown as { __nexoDiag?: string }).__nexoDiag ?? ''}</p> : null}
      {lane === 'nexo' && sections.length > 0 ? (
        <div className="panel">
          {sections.map((g) => (
            <section key={g.key}>
              <h2 className={`band-title sec-${g.key}`}>{SECTION_LABEL[g.key]} <span>{g.items.length}</span></h2>
              <ul className="rows">
                {g.items.map((c) => <Row key={c.id} onFude={onFude} card={c} now={now} onDone={onDone} onLater={onLater} onReady={onReady} onDiscard={onDiscard} onQuickReply={onQuickReply} hasDraft={withDraft?.has(c.id) ?? false} closeable={g.key === 'close'} pick={pickFor(c)} />)}
              </ul>
            </section>
          ))}
        </div>
      ) : lane === 'nexo' ? <p className="empty">Nexo has nothing open.</p> : groups.length === 0 ? (alarms.length > 0 ? null : <p className="empty">{lane === 'you' ? 'Nothing needs you.' : 'Nexo has nothing open.'}</p>) : (
        <div className="panel">
          {groups.map((g) => (
            <section key={g.key}>
              <h2 className={`band-title band-${g.key === 'later-prep' ? 'other' : g.band}`}>{g.label} <span>{g.items.length}</span></h2>
              <ul className="rows">
                {g.items.map((c) => <Row key={c.id} onFude={onFude} card={c} now={now} onDone={onDone} onLater={onLater} onReady={onReady} onDiscard={onDiscard} onQuickReply={onQuickReply} hasDraft={withDraft?.has(c.id) ?? false} pick={pickFor(c)} />)}
              </ul>
            </section>
          ))}
        </div>
      )}
      {selecting ? (
        <div className="join-bar" role="group" aria-label="Join cards">
          <span>{picks.length === 0 ? 'Tick two or more cards that are one request' : `${picks.length} selected`}</span>
          <button className="copy-main alt" disabled={picks.length < 2} onClick={() => { onJoin?.(mine.filter((c) => picks.includes(c.id))); stopSelecting(); }}>Join {picks.length >= 2 ? picks.length : ''}</button>
          <button className="chip-btn" onClick={stopSelecting}>Cancel</button>
        </div>
      ) : null}
      {hidden > 0 ? <a className="more-link" href="#/upcoming">{hidden} more in Upcoming</a> : null}
    </main>
  );
}

/** The next timed thing of his today, for the dot on the sun arc. */
function nextTimed(cards: Card[], now: number): { at: number; label: string } | undefined {
  let best: { at: number; label: string } | undefined;
  for (const c of cards) {
    if (c.status === 'done' || c.for !== 'you' || !c.due || c.due.length <= 10 || (c.type ?? '') === 'TRIP') continue;
    const at = Date.parse(c.due);
    if (Number.isNaN(at) || at <= now) continue;
    if (!best || at < best.at) best = { at, label: c.title ?? c.id };
  }
  return best;
}
