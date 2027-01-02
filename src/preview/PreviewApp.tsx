import { WebAskStrip } from '../WebAsk';
import { VoicePreview } from './VoicePreview';
import { OutboxLine } from '../OutboxLine';
import { WebPreview } from './WebPreview';
import { EDGES, EdgePreview } from './EdgePreview';
import { PendingBar } from '../PendingUploads';
import { PcWaiting } from '../pcupload';
import { AddSheet } from '../AddSheet';
import { SheetPreview } from '../ui/SheetPreview';
import { ShareSheet } from '../ShareSheet';
import { Browse } from '../Browse';
import { SettingsScreen } from '../SettingsScreen';
import { KajiView } from '../modules/kaji';
import { toShared, type SharedNight } from '../modules/kaji/sharedsleep';
import type { TimerDoc } from '../modules/kaji/sharedtimer';
import { GuestView } from '../modules/kaji/GuestApp';
import { Sky } from '../sky/Sky';
import { classify, skyState } from '../sky/sky';
import { housingFixture, kajiFixture } from '../modules/kaji/fixture';
import { Drafts } from '../Drafts';
import { DraftsPreview } from './DraftsPreview';
import { FindPreview } from './FindPreview';
import { NowPreview } from './NowPreview';
import { Money } from '../Money';
import { MoneyPreview } from './moneyFixture';
import { MoneyScreen, MoneyTab } from '../modules/kaji/MoneyScreen';
import { Notes } from '../Notes';
import { WhatsNew } from '../WhatsNew';
import { Shelf } from '../Shelf';
import { Upcoming } from '../Upcoming';
import { AGENDA_NOW, agendaCards } from './agendaFixture';
import { WakeSuggestion } from '../WakeSuggestion';
import { SleepScreen } from '../SleepScreen';
import { SleepFeedback } from '../SleepFeedback';
import { RestSheet } from '../RestSheet';
import type { RestRec } from '../restmodel';
import { bedDate, isoLocal, addDays, type SleepRec } from '../sleepmodel';
import { Thread } from '../Thread';
import { Homework } from '../modules/fude/Screen';
import { ComposePreview } from './ComposePreview';
import { VersionsPreview } from './VersionsPreview';
import { FudeCardWidget } from '../modules/fude/CardWidget';
import { Chat } from '../Chat';
import type { ChatMsg } from '../chatlogic';
import { CardLivePreview, ChatPreview } from './ChatPreview';
import { Today } from '../Today';
import { TabBar as Bar } from '../TabBar';
import { AddButtons } from '../AddButtons';
import { DeskPreview } from './DeskPreview';
import { SeenPreview } from './SeenPreview';
import { Desk } from '../desk/Desk';
import { ToastHost } from '../Toast';
import { flash } from '../toast';
import { useEffect, useState } from 'react';
import { WebLive } from './WebLive';
import { BuildLine } from '../Builds';
import type { Build, Card, CardCall, Draft, Entry, NexoStatus, TrainOption, TripStep } from '../types';
import type { EditRequest } from '../modules/fude/edits';
import type { TodayInfo } from '../strip';
import { StudyPage } from '../eco/StudyPage';
import { CourseView } from '../modules/course/View';
import { COURSE_FIXTURE, courseProgressFixture } from '../modules/course/fixture';
import { PaperAnswer, type PaperIO } from '../modules/course/Paper';
import type { Paper } from '../modules/course/View';
import { studyPageFixture } from './studyFixture';
import { setEcoSource, type EcoDocs } from '../eco/useEco';
import { ECO_ORIGIN, type EcoSummary } from '../eco/contract';

/** Invented Kanjiba summaries, relative to the real clock (the tile counts from Date.now()). Never read from Firestore. */
function ecoFixture(mode: string): EcoDocs {
  if (mode.startsWith('page-')) return studyPageFixture(mode.slice(5));
  if (mode.startsWith('study-')) return studyFixture(mode);
  if (mode !== 'fresh' && mode !== 'stale') return {};
  const t = Date.now();
  const at = mode === 'fresh' ? t - 20 * 60_000 : t - 3 * 86_400_000;
  const doc: EcoSummary = {
    v: 1, app: 'kanjiba', updatedAt: at, appVersion: '2.4.0', dueNow: 31, dueSchedule: [{ at: at + 3_600_000, n: 3 }, { at: t + 3_600_000, n: 5 }],
    newToday: 12, doneToday: 18, streakDays: 6, lastAnswerAt: at - 300_000, headline: 'N3 kanji: 34 due, 12 new',
    primary: { label: 'Study now', href: `${ECO_ORIGIN}/kanji-app/#/study.practice` }, links: [],
  };
  return { kanjiba: doc };
}
/** The Study block's states: a backlog in the buffer with a JLPT section due, both targets met, and no summaries. */
function studyFixture(mode: string): EcoDocs {
  if (mode === 'study-none') return {};
  const t = Date.now();
  const base = (app: 'kanjiba' | 'jlpt', over: Record<string, unknown>): EcoSummary => ({
    v: 1, app, updatedAt: t - 25 * 60_000, appVersion: '1.0.0', dueNow: 0, dueSchedule: [], newToday: 0, doneToday: 0, streakDays: 3,
    lastAnswerAt: t - 30 * 60_000, headline: '', links: [],
    primary: { label: 'Study', href: `${ECO_ORIGIN}/${app === 'jlpt' ? 'jlpt-app' : 'kanji-app'}/#/` }, ...over,
  } as EcoSummary);
  const done = mode === 'study-done';
  return {
    course: { v: 1, app: 'course', updatedAt: t - 25 * 60_000, appVersion: 'nexo', dueNow: done ? 0 : 4, dueSchedule: [], newToday: done ? 0 : 1, doneToday: done ? 4 : 0, streakDays: 2, lastAnswerAt: t - 30 * 60_000, headline: 'Lesson 3 of 5 · 6 min',
      primary: { label: 'Open', href: `${ECO_ORIGIN}/nexo-app/#/course` }, links: [], ...{ todayDone: done ? 1 : 0, todayTarget: 1 } },
    guitar: { v: 1, app: 'guitar', updatedAt: t - 25 * 60_000, appVersion: '0.1.0', dueNow: 6, dueSchedule: [], newToday: 0, doneToday: 2, streakDays: 4, lastAnswerAt: t - 30 * 60_000, headline: '6 skills due, 2 runs today',
    primary: { label: 'Practise', href: `${ECO_ORIGIN}/GHAPP/#/practise.auto` }, links: [] },
    kanjiba: base('kanjiba', { dueNow: done ? 0 : 180, buffered: 4212, bufferClearBy: '2027-03-14', todayTarget: mode === 'study-goal' ? 22 : 90, todayDone: done ? 92 : 34,
      doneToday: done ? 92 : 34, headline: 'N3: 180 due, 4,212 in buffer' }),
    jlpt: base('jlpt', { dueNow: done ? 0 : 33, todayTarget: 45, todayDone: done ? 45 : 12, headline: done ? 'Dojo 45/45 questions today · 160 this week' : 'Dojo 12/45 questions today · 127 this week' }),
  };
}
let ecoMode: string | null = null;
/** Every preview route gets a fixture source, so no preview ever opens a Firestore listener. */
function applyEcoFixture(mode: string) {
  if (ecoMode === mode) return;
  ecoMode = mode;
  const docs = ecoFixture(mode);
  const t = Date.now();
  const day = new Date(t + 9 * 3600_000).toISOString().slice(0, 10);
  const goal = mode === 'study-goal'
    ? { v: 1 as const, kind: 'goal' as const, app: 'kanjiba' as const, day, target: 22, minutes: 15, pauseNew: true, weekday: true, slot: '14:00' }
    : null;
  setEcoSource((_uid, onDocs) => { onDocs(docs, null, goal); return () => {}; }, 'preview');
}

(window as unknown as { __nexoDiag?: string }).__nexoDiag = '0.0.0 uid …demo';

/** The tab bar as the app draws it: on Today with the round buttons over it. */
function TabBar(p: Parameters<typeof Bar>[0]) {
  return <>{p.current === 'today' ? <AddButtons onAdd={() => {}} onVoice={() => {}} onPhotos={() => {}} /> : null}<Bar {...p} /></>;
}

/** Invented cards, so the screens can be rendered without signing in or touching real data. */
const NOW = new Date('2026-11-02T12:00:00+09:00');
const FIXTURES: Card[] = [
  { id: 'al', status: 'open', for: 'you', type: 'TASK', prio: 'high', alarm: true, title: 'Supervisor asks for the meeting summary before Monday', due: '2026-11-02T21:00:00+09:00', entryCount: 1, last: { by: 'nexo', text: 'His mail arrived at 16:02. A reply draft is on the Drafts tab.', ts: '2026-11-02T16:05:00+09:00' } },
  { id: 'a', status: 'open', for: 'you', type: 'ASSIGNMENT', title: 'Report for the polymer chemistry course', due: '2026-11-19T12:00:00+09:00', entryCount: 3, last: { by: 'nexo', text: 'Submit inline in the course site.', ts: '2026-11-01T10:00:00+09:00' } },
  { id: 'u', status: 'open', for: 'you', type: 'TASK', prio: 'high', title: 'Confirm the lab visit time with the supervisor', ask: 'Do you want Thursday 10:00 or Friday 14:00 for the visit?' },
  { id: 'b', status: 'open', for: 'you', type: 'TASK', title: 'Reply to the housing office about the lease form', due: '2026-11-01', entryCount: 2, last: { by: 'nexo', text: 'Draft ready, waiting for your approval.', ts: '2026-11-01T09:00:00+09:00' } },
  { id: 'c', status: 'open', for: 'you', type: 'TASK', title: 'Seminar 15:00, Building 3 room 204', due: '2026-11-02T15:00:00+09:00', place: 'Building 3, room 204', entryCount: 1 },
  { id: 'p1', status: 'open', for: 'you', type: 'TRIP', title: 'Trip to the studio Sat 7 Nov: leave 08:50', due: '2026-11-07T08:50:00+09:00', bring: [{ t: 'uniform' }, { t: 'water' }], place: 'Old Town' },
  { id: 'p2', status: 'open', for: 'you', type: 'TASK', title: 'Bicycle registration Thu 5 Nov 11:00', due: '2026-11-05T11:00:00+09:00', prio: 'high', bring: [{ t: 'ID card' }] },
  { id: 'i1', status: 'open', for: 'you', type: 'INFO', title: 'Lecture, room A', due: '2026-11-04T10:30:00+09:00' },
  { id: 'i2', status: 'open', for: 'you', type: 'INFO', title: 'Lab cleaning day, nothing to bring', due: '2026-11-02T18:00:00+09:00' },
  { id: 'an', status: 'open', for: 'you', type: 'ANSWER', title: 'Which documents the ward office needs', due: '2026-11-03' },
  { id: 'mt', status: 'open', for: 'you', type: 'MEETING', title: 'Group meeting, room 301', due: '2026-11-03T14:00:00+09:00' },
  { id: 'h', status: 'open', for: 'you', type: 'HOLIDAY', title: 'Holiday: Culture Day', due: '2026-11-02T00:00:00+09:00' },
  { id: 'f', status: 'open', for: 'nexo', title: 'Check the bank notice', due: '2026-11-02' },
  { id: 'g', status: 'open', for: 'you', type: 'TASK', title: 'Send Mia the commuter pass steps' },
];

const ENTRIES: Entry[] = [
  { id: '0000', by: 'eduardo', ts: '2026-10-30T10:12:00+09:00', text: 'They asked for the signed form by Monday. Can you check what they still need?' },
  { id: '0001', by: 'nexo', ts: '2026-10-30T10:31:00+09:00', text: 'They need the signed form and a copy of your residence card. Form: [housing form](https://example.org/form) or https://example.org/help. Nothing else is missing.', tools: ['Deep search', 'Mail'] },
  { id: '0002', by: 'nexo', ts: '2026-10-31T09:02:00+09:00', text: 'Draft ready, waiting for your approval.' },
];
const svgThumb = (c: string) => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="96" height="72"><rect width="96" height="72" fill="${c}"/><rect x="20" y="14" width="56" height="44" fill="#fff" opacity=".8"/></svg>`)}`;
const DRAFTS: Draft[] = [
  { id: 'd1', linkedNote: 'b', status: 'drafted', to: ['housing@example.org'], cc: ['a.very.long.address.example@dept.example.org'], subject: 'Re: Lease form for the winter term', text: 'Dear Tanaka-san,\n\nThank you for the reminder. I will bring the signed lease form and a copy of my residence card to the office on Monday morning. Please let me know if anything else is needed.' },
  { id: 'd2', status: 'drafted', copiedAt: '2026-11-01T10:00:00+09:00', to: ['events@example.org'], subject: 'Re: Thank you for the invitation', text: 'Thank you very much for the invitation. I look forward to the seminar on Monday afternoon.' },
  { id: 'd4', status: 'drafted', to: ['friend@example.org'], subject: 'Re: Saturday', text: 'See you Saturday.', sendRequestedAt: new Date(Date.now() - 4 * 60_000).toISOString() },
  { id: 'd5', status: 'sent', to: ['friend@example.org'], subject: 'Re: Dinner', text: 'x', sentAt: new Date(Date.now() - 3600_000).toISOString(), sentBy: 'nexo' },
  { id: 'd6', status: 'drafted', to: ['studio@example.org'], subject: 'Re: Shift on Tuesday', text: 'I can take the Tuesday shift.', revise: { text: 'mention that I arrive at 18:15', at: new Date(Date.now() - 6 * 60_000).toISOString(), by: 'eduardo' } },
  { id: 'd7', linkedNote: 'b', status: 'drafted', to: ['housing@example.org'], subject: 'Re: Signed lease form', text: 'Dear Tanaka-san,\n\nPlease find the signed lease form and a copy of my residence card attached.', attachments: [
    { id: 'f1', name: 'lease-page1.jpg', type: 'image/jpeg', driveId: 'x1', viewUrl: 'https://example.org/1' },
    { id: 'f2', name: 'lease-page2.jpg', type: 'image/jpeg', driveId: 'x2', viewUrl: 'https://example.org/2' },
    { id: 'f3', name: 'residence-card-copy-long-name.pdf', type: 'application/pdf', driveId: 'x3', viewUrl: 'https://example.org/3' }] },
  { id: 'd8', status: 'drafted', to: ['office@example.org'], subject: 'Re: Documents', text: 'I am attaching the documents you asked for.' },
  { id: 'd3', status: 'needs-info', topic: 'Reply about the bike registration', need: 'the frame number from the registration card' },
];

const INFO: TodayInfo = {
  updated: new Date(Date.now() - 40 * 60_000).toISOString(),
  weather: { place: 'Hillside', now: { temp: 12, text: 'partly cloudy' }, days: [
    { date: new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Tokyo' }), text: 'heavy drizzle', min: 12, max: 19, rain: 64, sunset: '17:00' },
    { date: new Date(Date.now() + 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Asia/Tokyo' }), text: 'rain', min: 14, max: 22, rain: 75 }] },
  transit: [{ line: '支線', status: '平常運転', ok: true }, { line: '本線', status: '遅延 15分', ok: false }],
  nextFree: { start: new Date(Date.now() + 16 * 86_400_000).toISOString().slice(0, 10), name: 'November Festival', kind: 'university', lab: 'confirm' },
  birthdays: [{ name: 'Mia', date: new Date(Date.now() + 6 * 86_400_000).toISOString().slice(0, 10) }],
};

const WORKING: NexoStatus = {
  health: { state: 'ok', note: '' },
  phase: 'working', startedAt: new Date(Date.now() - 3 * 60_000).toISOString(), queuedAt: null, total: 4, answered: 2, lastOutcome: null, lastEndedAt: null,
  cards: [
    { id: 'a', title: 'Reply to the housing office', answered: true },
    { id: 'b', title: 'Confirm the lab visit time', answered: true },
    { id: 'c', title: 'Bicycle registration Thu 5 Nov', answered: false },
    { id: 'd', title: 'Contact lens delivery on Friday', answered: false },
  ],
};

// A flat grey-blue square standing in for a photographed receipt.
const PHOTO = `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" fill="#b9c4d6"/><rect x="22" y="14" width="52" height="68" fill="#fff"/><path d="M30 28h36M30 38h36M30 48h24" stroke="#889" stroke-width="3"/></svg>')}`;

/** Invented nights ending 2026-11-04, with a believable spread of hours, ratings and factors. */
function fakeNights(): SleepRec[] {
  const spec: [number, number, number, number | null, string[]][] = [
    // [bed hour, bed minute, hours, rating, factors]
    [23, 10, 7.8, 4, ['exercise']], [23, 40, 6.5, 2, ['caffeine', 'screen']], [0, 20, 6.2, 2, ['screen', 'stress']], [23, 0, 8.1, 5, ['exercise']],
    [23, 30, 7.4, 3, []], [0, 40, 8.6, 4, ['alcohol']], [1, 10, 8.0, 3, ['alcohol', 'lateMeal']], [23, 15, 7.5, 4, []],
    [23, 50, 6.8, 2, ['caffeine', 'slowToSleep']], [22, 50, 8.2, 5, ['exercise']], [23, 20, 7.2, 3, ['stress']], [0, 5, 6.6, 2, ['screen', 'caffeine']],
    [23, 25, 7.9, 4, []], [23, 45, 7.0, 3, ['noiseLight']],
  ];
  return spec.map(([h, m, hours, rating, f], i) => {
    const night = addDays('2026-11-04', -(spec.length - 1 - i));
    const bed = bedDate(night, h, m);
    return { night, bed: isoLocal(bed), wake: isoLocal(new Date(bed.getTime() + hours * 3_600_000)), rating, factors: Object.fromEntries(f.map((k) => [k, true])), note: '', source: 'nexo-app' };
  });
}

/** Stands in for PM relaunch/cardcall.py: the press shows his message, the typing bubble with progress, then the answer. */
function LiveCallPreview({ card: start, closed = false }: { card: Card; closed?: boolean }) {
  // closed (nmxqz4rbsv50): the last in-card answer closed the card; the button stays and a press reopens it.
  const [card, setCard] = useState<Card>(closed ? { ...start, status: 'done', doneAt: '2026-10-31T09:41:00+09:00' } : start);
  const [entries, setEntries] = useState<Entry[]>([...ENTRIES, { id: '0003', by: 'eduardo', ts: '2026-10-31T09:40:00+09:00', text: 'Yes, go ahead.' },
    ...(closed ? [{ id: '0004', by: 'nexo', ts: '2026-10-31T09:41:00+09:00', text: 'Sent. Nothing else is needed from you.' }] : [])]);
  const [calls, setCalls] = useState<CardCall[]>([]);
  const press = (text: string, reopen = false) => {
    if (reopen) setCard((c) => { const { doneAt: _d, ...rest } = c; return { ...rest, status: 'open' }; });
    const ts = new Date().toISOString();
    const next = text ? [...entries, { id: String(Date.now()), by: 'eduardo', ts, text }] : entries;
    if (text) setEntries(next);
    const call: CardCall = { id: ts, cardId: card.id, ts, status: 'new' };
    setCalls([call]);
    const steps: [number, Partial<CardCall>][] = [[400, { status: 'working', note: 'Reading the card' }], [1400, { note: 'Searching the web' }], [2600, { status: 'done', reply: 'Sent. She has the form and the residence card copy; nothing else is needed from you.', replyIndex: next.length }]];
    for (const [ms, f] of steps) window.setTimeout(() => setCalls((cs) => cs.map((c) => ({ ...c, ...f }))), ms);
    // The entry itself reaches the card a few seconds after the answer, through the sync.
    window.setTimeout(() => setEntries((es) => [...es, { id: 'r', by: 'nexo', ts: new Date().toISOString(), text: 'Sent. She has the form and the residence card copy; nothing else is needed from you.' }]), 4200);
  };
  return <Thread card={card} entries={entries} drafts={[]} now={NOW} calls={calls} onBack={() => {}} onReply={() => {}} onDelete={() => {}} onCallNexo={press} />;
}

/** n-coins-1222: a shopping list ticked from the Clipboard. Ticks are kept here and in window.__ticks for the render check. */
function ClipListPreview() {
  const [cs, setCs] = useState<Card[]>([
    { id: 'cl1', status: 'open', for: 'nexo', type: 'TASK', title: 'Leave at 15:00 for the bread shopping and coins', due: '2026-12-23T15:00:00+09:00',
      items: ['Change notes for ¥100 coins (¥2,000, laundry)', 'Yeast', 'Raisins', 'Olives', 'Cream cheese', 'Ham', 'Bacon', 'Something small for the hosts (Thursday)', 'Check at home: flour 300 g, milk, egg, butter, sugar, salt'].map((text, i) => ({ id: `i${i}`, text, done: i === 1 })) },
    { id: 'cl2', status: 'open', for: 'you', type: 'TASK', title: 'Office counter', due: '2026-12-23T16:00:00+09:00', keyFacts: [{ label: 'Room', value: '204' }], bring: [{ t: 'Passport', got: true }, { t: 'Signed form' }] },
  ]);
  const log = (x: unknown[]) => { ((window as unknown as { __ticks?: unknown[] }).__ticks ??= []).push(x); };
  return (<><Today cards={cs} now={new Date('2026-12-23T14:55:00+09:00')} fromCache={false} onDone={() => {}} onLater={() => {}} onCallNexo={() => {}}
    onItem={(c, id, done) => { log([c.id, id, done]); setCs((all) => all.map((x) => (x.id === c.id ? { ...x, items: (x.items ?? []).map((i) => (i.id === id ? { ...i, done } : i)) } : x))); }}
    onBring={(c, n, got) => { log([c.id, n, got]); setCs((all) => all.map((x) => (x.id === c.id ? { ...x, bring: (x.bring ?? []).map((b, i) => (i === n ? { ...b, got } : b)) } : x))); }} /><TabBar current="today" draftCount={0} /></>);
}

/** A photo of an answer that is never sent anywhere: `paper-ready`, `paper-error` and `paper-requested` show what came back. */
function coursePaper(state: string): Paper {
  const thumb = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#f6f3ea"/><text x="20" y="90" font-size="20" font-family="cursive" fill="#223">yeast eats sugar, gives CO2</text></svg>')}`;
  const check = state === 'ready' ? { status: 'ready' as const, verdict: 'partial' as const, read: 'yeast eats sugar, gives CO2', note: 'It does not say that warmth speeds the yeast up.' }
    : state === 'error' ? { status: 'error' as const, message: 'The checker could not run just now.' } : { status: 'requested' as const };
  const io: PaperIO = { watch: (_q, _s, on) => { on(state ? { id: 'x', at: Date.now(), thumb, check } : null); return () => {}; }, send: async () => false };
  return (q, o) => <PaperAnswer key={q.id} io={io} q={q} reveal={o.reveal} verdict={o.verdict} since={o.since} />;
}

/** The course on an invented topic. Its links leave the preview, so `course-review` and `course-<step>` open each screen. */
function CoursePreview({ mode }: { mode: string }) {
  const [p, setP] = useState(() => courseProgressFixture(mode));
  const openId = mode === 'review' ? 'review' : mode === 'diag' || mode === 'diag-end' || mode.startsWith('paper') ? 'diagnosis' : ['read', 'ask', 'choice'].includes(mode) ? 'l03' : undefined;
  const paper = coursePaper(mode.startsWith('paper-') ? mode.slice(6) : '');
  return <><CourseView lessons={mode === 'loading' ? null : COURSE_FIXTURE} progress={p} openId={openId} paper={paper} onChange={(f) => setP(f)} />{openId ? null : <TabBar current="browse" draftCount={0} />}</>;
}

/** A full chat (80 kept messages) ending in a long reply; `preview:push` adds one more, keeping 80, as the live query does. */
function ChatLong() {
  const [msgs, setMsgs] = useState<ChatMsg[]>(() => Array.from({ length: 80 }, (_, i) => ({ id: String(i), by: i % 2 ? 'nexo' as const : 'you' as const, ts: new Date(Date.UTC(2026, 10, 5, 0, i)).toISOString(), status: 'done' as const,
    text: i === 79 ? Array.from({ length: 14 }, (_, n) => `Line ${n + 1} of the last reply, with the place and the time.`).join('\n') : `Message ${i}` })));
  useEffect(() => {
    const push = () => setMsgs((m) => [...m.slice(1), { id: `p${Date.now()}`, by: 'nexo', ts: new Date().toISOString(), text: 'A new message from Nexo.\nSecond line.\nLast line.' }]);
    window.addEventListener('preview:push', push);
    return () => window.removeEventListener('preview:push', push);
  }, []);
  return <Chat msgs={msgs} onBack={() => {}} onSend={() => {}} />;
}

export function PreviewApp({ route }: { route?: string } = {}) {
  const two = route?.endsWith('+two') ?? false;
  const which = route?.replace('+two', '') ?? window.location.hash.replace('#/preview', '').replace(/^\//, '');
  if (which.endsWith('-queued')) {
    // Any screen with two files waiting in the upload queue (the bar PendingUploads shows), e.g. homework-open-queued.
    const s = { count: 2, busy: false, error: '', needsTap: true };
    return <><PendingBar s={s} onFinish={() => {}} /><PreviewApp route={which.slice(0, -'-queued'.length)} /></>;
  }
  applyEcoFixture(/(?:^|-)eco-(fresh|stale|absent|study-busy|study-done|study-none|study-goal|page-(?:full|one|old|none|late))$/.exec(which)?.[1] ?? 'absent');
  if (EDGES.includes(which)) return <EdgePreview which={which} cards={FIXTURES} now={NOW} />;
  if (which === 'seen' || which === 'seen-upcoming') return <><SeenPreview cards={FIXTURES} now={NOW} upcoming={which === 'seen-upcoming'} /><TabBar current="today" draftCount={0} /></>;
  if (which === 'study') { applyEcoFixture('page-full'); return <><StudyPage cards={[]} /><TabBar current="browse" draftCount={0} /></>; }
  if (which.startsWith('course-')) return <CoursePreview key={which} mode={which.slice(7)} />;
  if (which.startsWith('now-')) { applyEcoFixture('study-busy'); return <NowPreview which={which.slice(4)} />; }
  if (which.startsWith('study-eco-')) return <><StudyPage cards={[]} /><TabBar current="browse" draftCount={0} /></>;
  if (which.startsWith('eco-')) {
    return (<><Today cards={FIXTURES} now={NOW} fromCache={false} onDone={() => {}} onLater={() => {}} onReady={() => {}} onDiscard={() => {}} onCallNexo={() => {}} info={INFO} /><TabBar current="today" draftCount={0} /></>);
  }
  if (which.startsWith('browse-eco-')) {
    return (<><Browse uid="preview" cards={FIXTURES} memos={4} /><TabBar current="browse" draftCount={DRAFTS.length} /></>);
  }
  const card = { ...(FIXTURES[2] as Card), bring: [{ t: 'Signed lease form', got: true }, { t: 'Residence card' }, { t: 'Pen' }], items: [{ id: 'i1', text: 'Ask about the deposit', done: false }], ask: 'Should I send the signed form on Monday, or wait for their reply?', qreplies: ['Send it Monday', 'Wait for their reply', 'Call them first'] };
  const fakeRest: RestRec[] = [
    { date: '2026-10-25', kind: 'full', wellbeing: 5, performance: 4, activities: { sleptIn: true, outside: true } },
    { date: '2026-11-01', kind: 'light', wellbeing: 3, performance: 3 },
    { date: '2026-11-07', kind: 'light', wellbeing: 4, performance: null },
    { date: '2026-11-08', kind: 'full', wellbeing: null, performance: null },
  ];
  if (which.startsWith('pending')) {
    const s = { count: 2, busy: false, error: which.includes('pc') ? new PcWaiting().message : which.includes('err') ? 'The Google window was closed before it finished. Your files are saved, tap Finish now to try again.' : '', needsTap: !which.includes('err'), ...(which.includes('stuck') ? { needsTap: false, error: 'No document to update', stuck: [{ id: 'u1', name: 'receipt-2026-12-30-with-a-long-name.jpg', inDrive: true }, { id: 'u2', name: 'form.pdf', inDrive: false }] } : {}) };
    return <><PendingBar s={s} onFinish={() => {}} onRemove={() => {}} /><main className="screen"><p className="notice">Today</p></main></>;
  }
  if (which.startsWith('sky-')) {
    // sky-<HHMM>-<weather>-<MMDD>-<mode>: the live background at that time, with the Kaji screen over it.
    const [, hhmm = '1200', w = 'clear', md = '1120', mode = 'subtle'] = which.split('-');
    const codes: Record<string, [number, number, number]> = { clear: [0, 5, 14], cloud: [3, 90, 12], rain: [61, 100, 9], snow: [73, 100, -1], storm: [95, 100, 18], fog: [45, 100, 8] };
    const [code, cloud, temp] = codes[w] ?? codes.clear!;
    const now = Date.parse(`2026-${md.slice(0, 2)}-${md.slice(2, 4)}T${hhmm.slice(0, 2)}:${hhmm.slice(2, 4)}:00+09:00`);
    const st = skyState({ now, weather: classify(code, cloud, temp), events: [{ kind: 'dojo' }, { kind: 'assignment', due: now + 3 * 3_600_000 }, { kind: 'kyoto' }] });
    const dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const { data, actions } = kajiFixture();
    if (which.endsWith('-today')) return (<><Sky state={st} dark={dark} mode={mode === 'full' ? 'full' : 'subtle'} still /><NowPreview which="event" /></>);
    return (<><Sky state={st} dark={dark} mode={mode === 'full' ? 'full' : 'subtle'} still /><KajiView data={data} actions={actions} lang="en" onLang={() => {}} link="" tab="today" /><TabBar current="browse" draftCount={0} /></>);
  }
  if (which.startsWith('guest')) {
    // guest-<tab>-<lang>: the app a household member gets, as Mia.
    const fx = kajiVariant(which);
    const data = { ...fx.data, me: 'b', timers: previewTimers(which) };
    const [, tab = 'today', lang = 'es'] = which.split('-');
    const lists = { lists: [{ id: 'l0', title: 'Daiso', at: 0, by: 'a' }, { id: 'l1', title: 'Compras', at: 1, by: 'a' }], items: [{ id: 'd1', listId: 'l0', text: 'El coagulante para el aceite', done: false, by: 'a', at: 1, price: 110 }, { id: 'i1', listId: 'l1', text: 'Leche', done: false, by: 'a', at: 1 }, { id: 'i2', listId: 'l1', text: 'Arroz', done: true, by: 'b', at: 0, doneAt: 5 }] };
    const ledger = [{ id: 'm1', at: Date.parse('2026-11-18T12:00:00+09:00'), by: 'a', paidBy: 'a', amount: 4280, text: 'Supermercado', kind: 'expense' as const }];
    const asks = [{ id: 'q1', kind: 'plan' as const, text: 'Cena en la estación el sábado 28', when: 1, by: 'b', byName: 'Mia', at: 1, state: 'sent' as const }, { id: 'q3', kind: 'call' as const, text: 'I marked that I made the dinner but it did not update', by: 'b', byName: 'Mia', at: 0, state: 'done' as const, answer: 'Nexo here. It is fixed: a finished chore now shows at once.' }];
    const none = which.endsWith('-empty');
    return <GuestView sleep={none ? [] : previewSleep()} recording={{ open: null, onBed: () => {}, onUp: () => {}, onSave: async () => {} }} data={data} actions={fx.actions} lang={lang as 'en' | 'es' | 'ja'} onLang={() => {}} link="" tab={tab as 'today'} onSignOut={() => {}} previewLists={none ? { lists: [], items: [] } : lists} previewLedger={none ? [] : ledger} previewAsks={none ? [] : asks} previewHousing={housingFixture()} />;
  }
  if (which.startsWith('kaji')) {
    const fx = kajiVariant(which);
    const none = which.endsWith('-empty');
    const member = which.includes('member');
    const data = { ...fx.data, ...(member ? { me: 'b' } : {}), timers: previewTimers(which) };
    const actions = fx.actions;
    const previewAsks = member ? [{ id: 'q1', kind: 'plan' as const, text: 'Cena en la estación el sábado 28', when: 1, by: 'b', byName: 'Mia', at: 1, state: 'sent' as const }, { id: 'q2', kind: 'question' as const, text: 'A qué hora es tu clase el jueves', by: 'b', byName: 'Mia', at: 0, state: 'done' as const }] : undefined;
    const tab = (which.split('-')[1] ?? 'today') as 'today' | 'week' | 'history' | 'balance' | 'stats' | 'sleep' | 'chores' | 'lists' | 'money' | 'house' | 'food' | 'more';
    const previewLedger = [{ id: 'm1', at: Date.parse('2026-11-18T12:00:00+09:00'), by: 'a', paidBy: 'a', amount: 4280, text: 'Supermercado', kind: 'expense' as const }, { id: 'm2', at: Date.parse('2026-11-16T12:00:00+09:00'), by: 'b', paidBy: 'b', amount: 1980, text: 'Detergente y esponjas', kind: 'expense' as const }, { id: 'm3', at: Date.parse('2026-11-12T12:00:00+09:00'), by: 'b', paidBy: 'b', amount: 2500, text: 'Prestado a Alex', kind: 'expense' as const, split: { a: 1 } }];
    const previewLists = { lists: [{ id: 'l0', title: 'Daiso', at: 0, by: 'a' }, { id: 'l1', title: 'Compras', at: 1, by: 'a' }, { id: 'l2', title: 'Trips', at: 2, by: 'b' }], items: [
      { id: 'd1', listId: 'l0', text: 'El coagulante para el aceite', done: false, by: 'a', at: 1, price: 110 }, { id: 'd2', listId: 'l0', text: 'Esponjas', done: false, by: 'b', at: 2 }, { id: 'd3', listId: 'l0', text: 'Ganchos adhesivos', done: true, by: 'b', at: 0, doneAt: 3, price: 220, ledgerId: 'm9' },
      { id: 'i1', listId: 'l1', text: 'Leche', done: false, by: 'a', at: 1 }, { id: 'i2', listId: 'l1', text: 'Huevos x10', done: false, by: 'b', at: 2 }, { id: 'i3', listId: 'l1', text: 'Detergente para ropa', done: false, by: 'a', at: 3 },
      { id: 'i4', listId: 'l1', text: 'Arroz', done: true, by: 'b', at: 0, doneAt: 5 }, { id: 'i5', listId: 'l1', text: 'Jabón de platos', done: true, by: 'a', at: 0, doneAt: 4 }] };
    const lang = (which.split('-')[2] ?? 'en') as 'en' | 'es' | 'ja';
    return (<><KajiView data={data} actions={actions} lang={lang} onLang={() => {}} link="https://example.test/#/kaji/join-h" tab={tab} sleep={none ? [] : previewSleep()} previewLists={none ? { lists: [], items: [] } : previewLists} previewLedger={none ? [] : previewLedger} previewHousing={housingFixture()} {...(previewAsks ? { previewAsks } : {})} /><TabBar current="browse" draftCount={0} /></>);
  }
  if (which.startsWith('fude-compose-')) {
    const st = which.slice('fude-compose-'.length);
    return <ComposePreview key={st} {...(st.startsWith('talk-') ? { talk: st.slice(5) } : {})} blank={st === 'fresh'} stage={(['prepare', 'dictate', 'check', 'submit'].includes(st) ? st : st === 'fresh' ? 'prepare' : 'dictate') as 'dictate'} />;
  }
  if (which.startsWith('fude-flow-')) {
    // fude-flow-<step>: the assignment flow at that step, with the fixtures of a half-finished 星野 report.
    const step = Number(which.slice('fude-flow-'.length)) || 1;
    const ME = '# ME\n\n## The block\n\nME. Alex Rivera, master\'s student, Data Science Center (Mori laboratory), Example University. My research predicts properties of materials with simulation and machine learning.\n\n## Language rule for Japanese output\n\nKeep in Latin letters what Japanese scientific writing leaves in English.\n';
    const text = '【Lecture Content】\n\nThe lecture covered extracellular vesicles (EVs), tiny membrane-bound particles released by cells. He then explained that drying a sample can distort the particles, whereas freezing them in liquid shows a state closer to the real one, and light-based measurements cannot detect every particle.\n\n【Discussion】\n\nI found the lecture eye-opening because it showed that a promising effect is only one part of developing a treatment, and 12 studies were mentioned.';
    const revised = text.replace('He then explained', 'The lecturer then explained').replace('drying a sample can distort the particles, whereas freezing them in liquid shows a state closer to the real one, and light-based measurements cannot detect every particle', 'a dried sample can look different from the real particles, while a frozen one looks closer to the real state, and counting with light misses the smallest particles');
    const fdoc = { id: 'fdflow', title: 'Submit 星野 report (11 Nov lecture) in KULMS by Tue 17 Nov 17:00', profile: 'report-en', cardId: 'n-asg', due: '2026-11-17T17:00:00+09:00', createdAt: '2026-11-16T01:00:00Z', updatedAt: '2026-11-16T02:00:00Z',
      text: step >= 5 ? text : '', ...(step === 6 ? { editRequest: { status: 'ready', text, instructions: '1. Call the teacher the lecturer instead of he\n2. Make the drying sentence easier to follow\n3. Add a sentence about funding', result: revised, items: [{ n: 1, instruction: 'Call the teacher the lecturer instead of he', status: 'applied', note: 'Changed in one place.' }, { n: 2, instruction: 'Make the drying sentence easier to follow', status: 'applied', note: 'Rewrote it in two linked clauses.' }, { n: 3, instruction: 'Add a sentence about funding', status: 'needs', note: 'The text and facts say nothing about funding.' }] } } : {}),
      ...(step === 9 ? { compareRequest: { status: 'ready', english: text, a: '細胞外小胞（EV）は、細胞が放出する脂質膜粒子である。', b: '細胞外小胞（EV）とは、細胞が放出する膜に包まれた微小な粒子である。', result: { summary: 'B is more faithful: it keeps both the membrane and the small size.', items: [{ n: 1, english: 'tiny membrane-bound particles', a: '脂質膜粒子', b: '膜に包まれた微小な粒子', pick: 'b', kind: 'omission', note: 'A drops the word tiny.' }], merged: '細胞外小胞（EV）とは、細胞が放出する膜に包まれた微小な粒子である。' } } } : {}), requirements: 'Due Tue 17 Nov 17:00 JST, no resubmission, max 10 points. Write it following 「レポート作成について」 and submit in KULMS.\n\nRequirements:\n1. 【講義内容】 summary of the lecture\n2. 【考察】 your own thoughts\n3. About 1000 Japanese characters',
      flow: { step, v: 2, lectureLanguage: 'ja', ...(step === 7 ? { naturalized: revised.replace('12 studies', '14 studies').replace('【Discussion】', '— 【Discussion】') } : {}), sources: { gmail: true, drive: true, mailspring: false, past: true }, ...(step >= 3 ? { contextItems: [{ id: 'c1', source: 'gmail', title: 'Nov 11 slide photos', from: 'me', date: '11 Nov', text: 'Slide 今日の内容: 細胞外小胞（EV）とは / EVの治療応用について', on: true, why: 'his own notes' }, { id: 'c2', source: 'drive', title: '20261111_104300.jpg', text: 'Bulk analysis NGS qPCR MS', on: false }] } : {}), ...(step >= 5 ? { research: 'EVs: exosomes 30-150 nm; sources: Buschmann 2021.' } : {}), ...(step === 11 ? { feedback: [{ id: 'fb1', at: '2026-11-24T05:10:00Z', step: 7, kind: 'idea', text: 'Replace the naturalize prompt: send the original text with an example, ask where it feels unnatural, check the changes against the constraints, then apply them.' }] } : {}) },
      ...(step === 2 ? { contextRequest: { status: 'ready', sources: { gmail: true, drive: true, mailspring: false, past: true }, items: [] } } : {}),
      ...(step >= 8 ? { translationDraft: '細胞外小胞（EV）は、細胞が放出する脂質膜粒子である。' } : {}) };
    const api = { me: ME, canCloseCard: true, pastFinals: [{ id: 'p1', title: 'Report on the 6 Nov lecture', text: 'What I learned\n\nThe lecture began with the idea that basic research can develop from unexpected encounters.' }], save: (_d: unknown, patch: unknown) => { ((window as unknown as { __flow?: unknown[] }).__flow ??= []).push(patch); }, facts: () => {}, requirements: () => {}, askContext: (_d: unknown, src: unknown, hint: unknown) => { ((window as unknown as { __ctx?: unknown[] }).__ctx ??= []).push([src, hint]); }, clearContext: () => {}, submit: async () => {}, reopen: () => {}, replaceText: (_d: unknown, t: unknown) => { ((window as unknown as { __replace?: unknown[] }).__replace ??= []).push(t); }, askEdits: () => {}, clearEdits: () => {}, askCompare: () => {}, clearCompare: () => {}, askAssignmentCheckJa: () => {}, clearAssignmentCheckJa: () => {}, askSourcesCheck: () => {}, clearSourcesCheck: () => {} };
    return (<><Homework sets={[]} docs={[fdoc as never]} openId="fdflow" flowApi={api} onCreate={() => {}} onAddItem={() => {}} onAnswer={() => {}} onCreateDoc={() => {}} onSaveDoc={() => {}} onModeDoc={() => {}} onFactsDoc={() => {}} onRequirements={() => {}} onAssignmentCheck={() => {}} onClearAssignmentCheck={() => {}} onTranslate={() => {}} onClearTranslate={() => {}} onSaveTranslation={() => {}} onCheckTranslation={() => {}} onClearTranslationCheck={() => {}} onReviewDoc={() => {}} onBase={(_d, b) => { ((window as unknown as { __base?: unknown[] }).__base ??= []).push(b); }} onNoteStatus={() => {}} onSelection={() => {}} onClearSelection={() => {}} notes={[]} /><TabBar current="browse" draftCount={0} /></>);
  }
  if (which === 'deadline') {
    const n9 = new Date('2026-11-09T14:00:00+09:00');
    const arr = (f: (h: number) => number) => Array.from({ length: 24 }, (_, h) => f(h));
    const info = {
      updated: '2026-11-09T13:44:04+09:00',
      weather: { place: 'Hillside', now: { temp: 14, text: 'cloudy' }, days: [
        { date: '2026-11-09', text: 'drizzle', min: 10, max: 14, rain: 80, sunrise: '06:24', sunset: '16:56', h: { feels: arr((h) => (h < 12 ? 9 : 13)), pop: arr((h) => (h >= 16 && h <= 18 ? 80 : 10)), wind: arr(() => 8), uv: arr(() => 1) } },
        { date: '2026-11-10', text: 'cloudy', min: 8, max: 15, rain: 20, sunrise: '06:25', sunset: '16:55', h: { feels: arr(() => 9), pop: arr(() => 10), wind: arr(() => 6), uv: arr(() => 2) } }] },
      alerts: [{ kind: 'jma', level: 'advisory', text: '大雨注意報' }],
      transit: [{ line: '支線', status: '遅延', ok: false }],
    };
    const cs = [
      { id: 'q', status: 'open', for: 'you', type: 'ASSIGNMENT', title: 'Quiz exercise sheet, KULMS', due: '2026-11-09T15:30:00+09:00', prio: 'high' },
      { id: 'l', status: 'open', for: 'you', type: 'ASSIGNMENT', title: 'Submit L21 文型・練習 in KULMS', due: '2026-11-09T23:59:00+09:00', prio: 'high' },
      { id: 'y', status: 'open', for: 'you', type: 'ASSIGNMENT', title: 'Hoshino report in KULMS', due: '2026-11-10T17:00:00+09:00', prio: 'high' },
    ] as Card[];
    return (<><Today cards={cs} now={n9} onFude={() => {}} fromCache={false} onDone={() => {}} onLater={() => {}} onCallNexo={() => {}} info={info as never} /><TabBar current="today" draftCount={0} /></>);
  }
  if (which === 'homework' || which === 'homework-open' || which === 'homework-read' || which === 'homework-proposal') {
    const mk = (id: string, title: string, due: string, answers: [string, string, string][]) => ({
      id, title, due, photos: [{ id: 'p1', name: 'L21 p121.jpg', viewUrl: 'https://drive.google.com/file/d/x/view' }, { id: 'p2', name: 'L21 p122.jpg', viewUrl: 'https://drive.google.com/file/d/y/view' }], createdAt: '2026-11-09T01:00:00Z', updatedAt: '2026-11-09T02:00:00Z',
      items: Object.fromEntries(answers.map(([n, prompt, answer], i) => [n, { n, order: i, prompt, answer, status: answer ? 'answered' : 'open', ...(n === '2' ? { status: 'hint', hint: 'Look at the particle after 学校.' } : {}) }])),
    }) as never;
    const asAny = (x: unknown) => x as { items: Record<string, unknown> };
    const page = (c: string) => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='96' height='128'><rect width='96' height='128' fill='${c}'/><g stroke='#888' stroke-width='3'><line x1='10' y1='24' x2='86' y2='24'/><line x1='10' y1='44' x2='70' y2='44'/><line x1='10' y1='64' x2='80' y2='64'/><line x1='10' y1='84' x2='60' y2='84'/></g></svg>`)}`;
    const sets = [mk('a', 'L21 文型・練習', '2026-11-09T23:59:00+09:00', [['1', '私は＿＿＿が好きです。', '音楽'], ['2', '＿＿＿に行きます。', '学校'], ['3', '昨日は＿＿＿。', '']]), mk('b', '中級II quiz prep', '2026-11-12T13:15:00+09:00', [])];
    (asAny(sets[0]).items as Record<string, unknown>)['3'] = { n: '3', order: 2, prompt: '（　）は昨日雨でした。', type: 'choice', options: ['①今日', '②昨日', '③明日'], answer: '', status: 'open' };
    (asAny(sets[0]).items as Record<string, unknown>)['4'] = { n: '4', order: 3, prompt: '学校 / 行きます / に / 私は', type: 'reorder', options: ['学校', '行きます', 'に', '私は'], answer: '', status: 'open' };
    const fresh = { ...(sets[0] as unknown as object), items: {}, id: 'c', title: 'L22 文型・練習' } as never;
    const withProposal = { ...(fresh as object), proposed: [{ n: '1', prompt: '私は＿＿＿が好きです。' }, { n: '2', prompt: '＿＿＿に行きます。' }, { n: '3', prompt: '昨日は＿＿＿？' }, { n: '4', prompt: '先生に作文を（　）いただきたいのですが、今週の金曜日の午後は研究室にいらっしゃいますでしょうか。', type: 'choice', options: ['①直して', '②直されて', '③お直しになって', '④直していただいて、もう一度見て'] }, { n: '5', prompt: 'もし時間があれば／一緒に／京都の古いお寺を／見に行きませんか／来週の日曜日に', type: 'reorder', options: ['もし時間があれば', '一緒に', '京都の古いお寺を', '見に行きませんか', '来週の日曜日に'] }], transcribe: { status: 'ready', notes: 'Skipped the grammar box at the top.', at: 'x' } } as never;
    if (which === 'homework-read' || which === 'homework-proposal') {
      return (<><Homework sets={[which === 'homework-read' ? fresh : withProposal]} openId="c" thumbs={{ p1: page('#e9e5fb'), p2: page('#fdf1d6') }} onPhotos={async () => {}} onRead={() => {}} onConfirm={() => {}} onDiscard={() => {}} onCreate={() => {}} onAddItem={() => {}} onAnswer={() => {}} /><TabBar current="browse" draftCount={0} /></>);
    }
    return (<><Homework sets={sets} {...(which === 'homework-open' ? { openId: 'a' } : {})} thumbs={{ p1: page('#e9e5fb'), p2: page('#fdf1d6') }} onPhotos={async (_s, files) => { (window as unknown as { __photos?: number }).__photos = files.length; }} onCreate={() => {}} onAddItem={() => {}} onAnswer={(_s, i, t) => { ((window as unknown as { __saves?: [string, string][] }).__saves ??= []).push([i.n, t]); }} onCheck={() => {}} onContext={() => {}} exports={[{ id: 'x1', format: 'pdf', name: 'L21_文型_練習.pdf', mime: 'application/pdf', size: 104580, version: 2, instructions: ['Question text with each answer, English headings', 'Put my name at the top'], at: '2026-11-09T07:40:00Z', data: btoa('%PDF-1.4 test'), spec: { title: 'L21 文型・練習', subtitle: 'Alex Rivera', blocks: [{ type: 'heading', text: 'Answers' }, { type: 'qa', n: '1', question: '私は＿＿＿が好きです。', answer: '音楽' }, { type: 'qa', n: '2', question: '（　）に行きます。', options: ['①学校を', '②学校に'], answer: '②学校に' }, { type: 'qa', n: '3', question: '昨日は＿＿＿。', answer: '' }, { type: 'note', text: 'Question 3 is still to do.' }] } }]} onExport={(_s, f, t, id) => { ((window as unknown as { __exp?: unknown[] }).__exp ??= []).push([f, t, id]); }} chat={[{ id: 'm1', by: 'you', text: 'Why は and not が?', ts: '2026-11-09T07:00:00Z', n: '1' }, { id: 'm2', by: 'tutor', text: 'は marks the topic you are talking about; が marks the thing that likes or does. Try making your own sentence with 好き.', ts: '2026-11-09T07:00:05Z', n: '1' }]} onChat={(_s, t) => { ((window as unknown as { __chat?: string[] }).__chat ??= []).push(t); }} /><TabBar current="browse" draftCount={0} /></>);
  }
  if (which === 'fude-home') {
    const at = (h: number) => new Date(NOW.getTime() + h * 3_600_000).toISOString();
    const para = (id: string) => ({ id, kind: 'para' as const, text: 'x' });
    const mk = (id: string, title: string, o: object) => ({ id, title, profile: 'report-en', text: '', createdAt: at(-200), updatedAt: at(-5), ...o });
    const docs = [
      mk('a', 'Hoshino report (28 Oct lecture): submit on KULMS by Wed', { due: at(46), text: 'word '.repeat(412), flow: {}, compose: { v: 3, stage: 'dictate', keep: ['1', '2', '3'], slots: ['1', '2', '3', '4', '5'].map(para) } }),
      mk('b', 'Write the summary of the group meeting, submit by Friday', { due: at(100), flow: { step: 3, v: 2 } }),
      mk('c', 'Class presentation slides: upload one PDF', { due: at(400) }),
      mk('d', 'Submit the Sato report (13 Oct lecture) in KULMS', { due: at(-150), text: 'word '.repeat(480), flow: { submittedAt: at(-160) } }),
      mk('e', 'Mori report (6 Oct lecture)', { due: at(-300), text: 'word '.repeat(455), flow: { submittedAt: at(-310) } }),
    ] as never;
    const sets = [{ id: 's', title: 'L21 文型・練習', due: at(70), photos: [], createdAt: at(-30), updatedAt: at(-3), items: { 1: { n: '1', order: 0, prompt: '', answer: 'a', status: 'answered' }, 2: { n: '2', order: 1, prompt: '', answer: '', status: 'open' } } }] as never;
    return (<><Homework now={NOW} sets={sets} docs={docs} onCreate={() => {}} onCreateDoc={() => {}} onAddItem={() => {}} onAnswer={() => {}} /><TabBar current="browse" draftCount={0} /></>);
  }
  if (which === 'fude-changes' || which === 'fude-doc' || which === 'fude-list' || which === 'fude-suggest' || which === 'fude-rewrite' || which === 'fude-translate') {
    const docs = [{ id: 'fdx', title: 'Hoshino report', profile: 'report-en', ...(which === 'fude-suggest' || which === 'fude-rewrite' ? { mode: 'suggest' } : {}), ...(which === 'fude-changes' ? { mode: 'suggest', base: 'Today I learned how a small enzyme rise is judged. The rise was 7.9 percent, small, but the check was done twice. A smaller step does not remove an observed concern.' } : {}), ...(which === 'fude-translate' ? { facts: 'DJ-1 hydrolyses cPGA.', requirements: '1) Summary. 2) Relate it to your own research.', assignmentCheck: { status: 'ready', text: 'x', items: [{ req: 'Part 1: summary of newly learned findings', status: 'met', evidence: 'The lecture by Prof. Kondo focused on how to determine', gap: '' }, { req: 'Part 1: techniques', status: 'partial', evidence: 'In a Phos-tag SDS-PAGE experiment', gap: 'Phos-tag is named but not explained.' }, { req: 'Part 2: relate to your own research', status: 'missing', evidence: '', gap: 'The text never mentions your research.' }] }, translationDraft: 'PINK1はミトコンドリアに蓄積する。肝酵素の上昇は小さい。', translationCheck: { status: 'ready', english: 'x', japanese: 'PINK1はミトコンドリアに蓄積する。肝酵素の上昇は小さい。', items: [{ find: '蓄積する', en: 'accumulates', kind: 'hedge', msg: 'The English hedges; the Japanese is definite.', fix: '蓄積しうる' }, { find: '', en: 'whereas it is degraded in healthy mitochondria', kind: 'omission', msg: 'The contrast with healthy mitochondria is missing.', fix: '' }] }, translationRequest: { status: 'ready', text: 'Today I learned how a small liver-enzyme rise is judged.', items: [{ kind: 'term', en: 'liver-enzyme rise', ja: '肝酵素の上昇', note: '' }, { kind: 'term', en: 'Phos-tag SDS-PAGE', ja: 'Phos-tag SDS-PAGE', note: 'keep in Latin letters' }, { kind: 'name', en: 'Watanabe et al.', ja: '', note: 'keep the Latin spelling' }, { kind: 'nuance', en: 'fits the mutant being unable', ja: '', note: 'consistent with, not proof' }] } } : {}), ...(which === 'fude-rewrite' ? { selectionRequest: { status: 'ready', mode: 'rewrite', text: 'A smaller step does not remove an observed concern', fix: 'A smaller step does not make an observed concern go away', msg: 'Plainer verb.' } } : {}), due: '2026-11-10T17:00:00+09:00', createdAt: '2026-11-09T01:00:00Z', updatedAt: '2026-11-09T02:00:00Z',
      text: 'Today I learned how a small liver-enzyme rise is judged. The rise was 7.9 percent — small, but I performed the check twice. A smaller step does not remove an observed concern, so the team investigates.' }] as never;
    return (<><Homework sets={[]} docs={docs} {...(which === 'fude-changes' || which === 'fude-doc' || which === 'fude-suggest' || which === 'fude-rewrite' || which === 'fude-translate' ? { openId: 'fdx' } : {})} onCreate={() => {}} onAddItem={() => {}} onAnswer={() => {}} onCreateDoc={() => {}} onSaveDoc={() => {}} onModeDoc={() => {}} onFactsDoc={() => {}} onRequirements={() => {}} onAssignmentCheck={() => {}} onClearAssignmentCheck={() => {}} onTranslate={() => {}} onClearTranslate={() => {}} onSaveTranslation={() => {}} onCheckTranslation={() => {}} onClearTranslationCheck={() => {}} onReviewDoc={(_d, _p, a) => { ((window as unknown as { __rev?: boolean[] }).__rev ??= []).push(a === true); }} onBase={(_d, b) => { ((window as unknown as { __base?: unknown[] }).__base ??= []).push(b); }} onNoteStatus={() => {}} onSelection={(_d, m, t, q) => { ((window as unknown as { __sel?: unknown[] }).__sel ??= []).push([m, t, q]); }} onClearSelection={() => {}} notes={[{ id: 'n1', find: 'I performed the check', kind: 'rule', msg: 'A claim about what you did: only if you confirmed it.', fix: '', status: 'open' }, { id: 'n2', find: 'A smaller step does not', kind: 'grammar', msg: 'Sentence starts oddly.', fix: 'A smaller step will not', status: 'open' }]} /><TabBar current="browse" draftCount={0} /></>);
  }
  if (which === 'fude-versions') return <VersionsPreview />;
  if (which === 'fude-widget') {
    const card = { ...(FIXTURES[2] as Card), type: 'ASSIGNMENT', title: 'Submit the Hoshino report in KULMS', due: '2026-11-10T17:00:00+09:00', ask: undefined } as unknown as Card;
    return <Thread card={card} entries={ENTRIES} drafts={[]} now={NOW} onBack={() => {}} onReply={() => {}} onDelete={() => {}} widget={<FudeCardWidget uid="preview" card={card} />} />;
  }
  if (which === 'rest') {
    return (<><SleepScreen recs={fakeNights()} cards={[]} now={new Date('2026-11-09T20:10:00+09:00')} rest={fakeRest} restActions={{ onMark: () => {}, onUndo: () => {}, onRate: () => {} }} /><TabBar current="browse" draftCount={0} /></>);
  }
  if (which === 'rest-checkin') {
    return (<><Today cards={[]} now={new Date('2026-11-08T19:00:00+09:00')} fromCache={false} onDone={() => {}} onLater={() => {}} onCallNexo={() => {}} rest={fakeRest} onRateRest={() => {}} /><TabBar current="today" draftCount={0} /></>);
  }
  if (which === 'rest-sheet') {
    return (<><Today cards={[]} now={NOW} fromCache={false} onDone={() => {}} onLater={() => {}} onCallNexo={() => {}} /><RestSheet rec={fakeRest[3] as RestRec} ask="wellbeing" onSave={() => {}} onClose={() => {}} /></>);
  }
  if (which === 'rest-sheet-next') {
    return (<><Today cards={[]} now={NOW} fromCache={false} onDone={() => {}} onLater={() => {}} onCallNexo={() => {}} /><RestSheet rec={fakeRest[2] as RestRec} ask="performance" onSave={() => {}} onClose={() => {}} /></>);
  }
  if (which === 'sleep') {
    return (<><SleepScreen recs={fakeNights()} cards={[{ id: 'e', status: 'open', for: 'you', title: 'Lecture, room A', due: '2026-11-06T09:00:00+09:00', place: 'Main campus campus' }]} now={new Date('2026-11-05T21:10:00+09:00')} /><TabBar current="browse" draftCount={0} /></>);
  }
  if (which.startsWith('sleep-card')) {
    const nights = fakeNights();
    const missedState = which === 'sleep-card-missed' || which === 'sleep-card-missed-add';
    const nowS = missedState ? new Date('2026-11-06T10:30:00+09:00') : new Date(which === 'sleep-card-morning' ? '2026-11-06T07:10:00+09:00' : (which === 'sleep-card-asleep' || which === 'sleep-card-edit') ? '2026-11-06T00:05:00+09:00' : '2026-11-05T22:10:00+09:00');
    const open = { night: '2026-11-05', bed: isoLocal(new Date('2026-11-05T23:44:31+09:00')), wake: null, rating: null, factors: {}, note: '' } as SleepRec;
    // Missed: last night (11-05) and 11-03 have no record, as when Go to bed was never pressed.
    const recs = missedState ? nights.filter((r) => r.night !== '2026-11-05' && r.night !== '2026-11-03') : which === 'sleep-card-evening' ? nights : [...nights, open];
    const cs: Card[] = [{ id: 'e', status: 'open', for: 'you', title: 'Lecture, room A', due: '2026-11-06T09:00:00+09:00', place: 'Main campus campus' }];
    return (<><main className="screen"><header className="top"><div><span className="kicker">THURSDAY 5 NOVEMBER</span><h1>Today</h1></div></header>
      <WakeSuggestion cards={cs} now={nowS} sleep={recs} onGoToBed={() => {}} onUndoBed={() => {}} onImUp={() => {}} onRate={() => {}} onEditTimes={() => {}} onAddNight={() => {}} startOpen={which === 'sleep-card-edit' ? 'edit' : which === 'sleep-card-missed-add' ? 'add' : undefined} /></main><TabBar current="today" draftCount={0} /></>);
  }
  if (which === 'sleep-feedback') {
    return (<><Today cards={[]} now={NOW} fromCache={false} onDone={() => {}} onLater={() => {}} onCallNexo={() => {}} /><SleepFeedbackPreview /></>);
  }
  if (which === 'clipboard-list') return <ClipListPreview />;
  if (which === 'clipboard' || which === 'clipboard-late') {
    // Invented number, drawn as bars: the screen is what is under test, not the code.
    const bars = Array.from({ length: 60 }, (_, i) => `<rect x="${180 + i * 7}" y="185" width="${1 + ((i * 7) % 5)}" height="95"/>`).join('');
    const pic = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="780" height="330"><rect width="780" height="330" fill="#fff"/><text x="390" y="150" font-size="60" font-weight="700" text-anchor="middle" font-family="sans-serif">1111-22222-3333</text>${bars}</svg>`)}`;
    const cs: Card[] = [
      { id: 'cb1', status: 'open', for: 'you', type: 'TASK', title: 'Pay the invoice ¥1,234 at the convenience store', due: '2026-12-23T09:00:00+09:00', files: [{ id: 'q', name: 'Store barcode', type: 'image/png', where: 'inline' }],
        keyFacts: [{ label: 'Amount', value: '¥1,234' }, { label: 'Payment number', value: '1111-22222-3333' }, { label: 'Say', value: 'インターネット代金支払' }] },
      { id: 'cb2', status: 'open', for: 'you', type: 'TASK', title: 'Language class (Zoom)', due: '2026-12-23T11:15:00+09:00', dueEnd: '12:45',
        keyFacts: [{ label: 'Join', value: 'https://example.org/j/1' }, { label: 'Meeting ID', value: '000 1111 2222' }, { label: 'Passcode', value: '000000' }, { label: 'Phone', value: '075-000-0000' }, { label: 'Room', value: 'Online' }] },
    ];
    const hrs = (f: (h: number) => number) => Array.from({ length: 24 }, (_, i) => f(i));
    const day = (date: string, text: string, min: number, max: number, pop: (h: number) => number) => ({ date, text, min, max, rain: Math.max(...hrs(pop)), sunset: '16:50', h: { feels: hrs((h) => min - 2 + Math.round((max - min) * Math.sin((Math.PI * h) / 24))), pop: hrs(pop), wind: hrs(() => 5), uv: hrs(() => 1) } });
    const info: TodayInfo = { updated: '2026-12-22T19:40:00+09:00', weather: { place: 'Hillside', now: { temp: 7, text: 'mostly clear' }, days: [
      day('2026-12-22', 'mostly clear', 2, 12, () => 0), day('2026-12-23', 'light drizzle', 4, 13, (h) => (h >= 20 ? 87 : h < 3 ? 55 : 5)),
      day('2026-12-24', 'heavy showers', 6, 11, (h) => (h < 9 || (h > 13 && h < 17) || h > 21 ? 80 : 20)), day('2026-12-25', 'cloudy', -1, 8, (h) => (h === 14 || h === 15 ? 40 : 0)), day('2026-12-26', 'snow', -3, 4, (h) => (h > 5 && h < 11 ? 70 : 0))] } };
    return (<><Today cards={cs} now={new Date(which === 'clipboard' ? '2026-12-22T20:00:00+09:00' : '2026-12-23T09:30:00+09:00')} info={info} fromCache={false} onDone={() => {}} onLater={() => {}} onCallNexo={() => {}} watchPics={(_id, on) => { on([{ id: 'q', thumb: pic }]); return () => {}; }} /><TabBar current="today" draftCount={0} /></>);
  }
  if (which === 'incoming') {
    const n = new Date('2026-11-02T12:00:00+09:00');
    const at = (min: number) => new Date(n.getTime() + min * 60_000).toISOString();
    const cs: Card[] = [
      { id: 'i1', status: 'open', for: 'you', type: 'CLASS', title: 'Online Japanese class with Ono sensei', due: at(8), place: 'Zoom', last: { by: 'nexo', text: 'Join here: https://us02web.zoom.us/j/81234567890?pwd=abc', ts: at(-600) } },
      { id: 'i2', status: 'open', for: 'you', type: 'MEETING', title: 'Lab meeting', due: at(-3), place: 'Building 3, room 204' },
      { id: 'i3', status: 'open', for: 'you', type: 'TASK', title: 'Reply to the housing office about the lease form', due: '2026-11-02' },
      FIXTURES[0] as Card,
    ];
    return (<><Today cards={cs} now={n} fromCache={false} onDone={() => {}} onLater={() => {}} onCallNexo={() => {}} /><TabBar current="today" draftCount={0} /></>);
  }
  if (which.startsWith('today-trip')) {
    // The trip happening today as the alarm at the top, with routes from two operators (nmxnv0db5ok0) and its bring list.
    const now = new Date('2026-11-03T15:40:00+09:00');
    const keihan = (id: string, start: string, board: string, change: string, arrive: string, pick = false): TrainOption => ({ id, start, leave: start, arrive, pick, txt: '京阪宇治線, change at 中書島, 京阪本線特急', steps: [
      { kind: 'walk', from: 'Home', to: '黄檗(京阪線)', start, end: board, min: 10, txt: 'Walk from Home to the platform' },
      { kind: 'train', board, alight: change, from: '黄檗(京阪線)', to: '中書島', line: '京阪宇治線', toward: '中書島', platform: '1番線' },
      { kind: 'change', at: '中書島', wait_min: 4, from_platform: '3番線', to_platform: '1番線' },
      { kind: 'train', board: change, alight: arrive, from: '中書島', to: '丹波橋', line: '京阪本線特急', toward: '出町柳', platform: '1番線' },
    ] as TripStep[] });
    const jr = (id: string, start: string, board: string, arrive: string): TrainOption => ({ id, start, leave: start, arrive, txt: 'ＪＲ奈良線, change at 桃山, 近鉄京都線', steps: [
      { kind: 'walk', from: 'Home', to: '黄檗(奈良線)', start, end: board, min: 12, txt: 'Walk to the JR platform' },
      { kind: 'train', board, alight: '16:20', from: '黄檗(奈良線)', to: '桃山', line: 'ＪＲ奈良線', toward: '京都', platform: '1番線' },
      { kind: 'walk', from: '桃山', to: '桃山御陵前', min: 6, txt: 'Walk to 桃山御陵前' },
      { kind: 'train', board: '16:31', alight: arrive, from: '桃山御陵前', to: '丹波橋', line: '近鉄京都線急行', toward: '京都', platform: '2番線' },
    ] as TripStep[] });
    // A place far from the station: the city bus or the subway for the last stretch, and the walk it replaces (n-trip-buses).
    const far = (id: string, start: string, board: string, change: string, at: string, arrive: string, last: TripStep[], x: Partial<TrainOption> = {}): TrainOption => ({ id, start, leave: start, arrive, txt: '', steps: [
      ...(keihan(id, start, board, change, at).steps ?? []).map((s, i) => (i === 3 ? { ...s, to: '三条(京都府)' } : s)), ...last], ...x });
    const bus = far('b1', '16:00', '16:10', '16:26', '16:40', '17:24', [{ kind: 'walk', from: '三条(京都府)', to: '三条京阪前', start: '16:42', end: '16:45', min: 3, txt: 'Walk' },
      { kind: 'train', board: '16:47', alight: '17:20', from: '三条京阪前', to: '東高縄町', line: '京都市営バス 37号系統', toward: '西賀茂車庫', note: 'via 北大路バスターミナル・上賀茂御薗橋' },
      { kind: 'walk', from: '東高縄町', to: 'The hall', start: '17:22', end: '17:24', min: 2, txt: 'Walk to The hall' }], { pick: true, fare: 590, pay: 230 });
    const sub = far('b2', '16:00', '16:10', '16:26', '16:40', '17:19', [{ kind: 'walk', from: '三条(京都府)', to: '三条京阪', start: '16:42', end: '16:44', min: 2, txt: 'Walk' },
      { kind: 'train', board: '16:47', alight: '16:51', from: '三条京阪', to: '烏丸御池', line: '京都市営東西線', toward: '太秦天神川' }, { kind: 'change', at: '烏丸御池', wait_min: 5 },
      { kind: 'train', board: '16:56', alight: '17:03', from: '烏丸御池', to: '北大路', line: '京都市営烏丸線', toward: '国際会館' },
      { kind: 'walk', from: '北大路', to: 'The hall', start: '17:07', end: '17:19', min: 12, txt: 'Walk to The hall' }], { fare: 620, pay: 260, last: true });
    const trip: Card = { id: 'tt', status: 'open', for: 'you', type: 'TRIP', trip: true, title: 'Leave 16:00 for the housing office, Tue 3 Nov', due: '2026-11-03T16:00:00+09:00', place: 'Housing office, 丹波橋',
      bring: [{ t: 'Residence card' }, { t: '認印', got: true }, 'Bank book' as never],
      last: { by: 'nexo', ts: '', text: 'Office phone 075-611-2345, mail desk@example.jp, map https://example.org/office' },
      plan: { from: 'Home', to: 'Housing office', why: 'Visit at 17:00', out: { leave: '16:00', arrive: '16:28', ...(which === 'today-trip-jr' ? { selected: 'j1' } : {}), options: which === 'today-trip-bus' ? [bus, sub] : [keihan('k1', '15:48', '15:58', '16:14', '16:16'), keihan('k2', '16:00', '16:10', '16:26', '16:28', true), keihan('k3', '16:12', '16:22', '16:38', '16:40'), jr('j1', '15:55', '16:07', '16:36'), jr('j2', '16:10', '16:22', '16:51')] }, back: null, know: ['The office closes at 18:00.'] } };
    const other: Card = { id: 'o1', status: 'open', for: 'you', title: 'Reply to the lab about the seminar slot', due: '2026-11-03T18:00:00+09:00', last: { by: 'nexo', ts: '', text: 'Their address is lab-office@example.jp; phone 0774-38-3000.' } };
    return (<><Today cards={[trip, other]} now={now} fromCache={false} onDone={() => {}} onLater={() => {}} onCallNexo={() => {}} onTripSelect={() => {}} onBring={() => {}} /><TabBar current="today" draftCount={0} /></>);
  }
  if (which === 'thread-single' || which === 'thread-multi') {
    const multi = which === 'thread-multi';
    const { last: _l, ...rest } = card as Card & { last?: unknown };
    const oc: Card = { ...rest, ask: multi ? 'Which days can you do the lab tour?' : 'Should I send the signed form on Monday, or wait for their reply?', askOptions: multi ? { mode: 'multi', options: ['Mon 12/22', 'Tue 12/23', 'Wed 12/24', 'Fri 12/26 afternoon'] } : { mode: 'single', options: ['Send it Monday', 'Wait for their reply', 'Call them first'] } };
    return <Thread card={oc} entries={ENTRIES} drafts={[]} now={NOW} onBack={() => {}} onReply={(t) => { ((window as unknown as { __replies?: string[] }).__replies ??= []).push(t); }} onDelete={() => {}} />;
  }
  // Drafts and Notes with the open one beside the list: desk-two-drafts-open-s2, desk-two-notes
  if (which.startsWith('desk-two-')) return <Desk split two current={which.includes('notes') ? 'notes' : 'drafts'} counts={{ today: 3, drafts: 7 }} cards={FIXTURES} memos={4} onNew={() => {}} onDone={() => {}} onLater={() => {}} onTwo={() => {}}><PreviewApp route={`${which.slice(9)}+two`} /></Desk>;
  // any other preview inside the computer layout: desk-in-drafts
  if (which.startsWith('desk-in-')) return <Desk current={which.slice(8)} counts={{ today: 3, drafts: 4 }} cards={FIXTURES} memos={4} onNew={() => {}} onDone={() => {}} onLater={() => {}}><PreviewApp route={which.slice(8)} /></Desk>;
  if (which.startsWith('desk')) return <DeskPreview cards={FIXTURES} entries={ENTRIES} now={NOW} info={INFO} start={which.endsWith('-open') ? card.id : null} upcoming={which.endsWith('upcoming')} one={which.startsWith('desk-one')} />;
  if (which === 'thread') {
    // nmxwrxndo7mg: key facts in the header box, and the linked drafts' current text in the thread.
    const facts: Card = { ...card, keyFacts: [{ label: 'Amount', value: '¥120,000' }, { label: 'Account (普通)', value: '1234567' }, { label: 'Payee', value: '(株)サンプル不動産' }, { label: 'Deadline', value: 'Fri 25 Dec' }, { label: 'Join', value: 'https://meet.example.org/j/00000000000?pwd=example' }] };
    return <Thread card={facts} entries={ENTRIES} drafts={DRAFTS.map((d) => d.id === 'd1' ? { ...d, linkedNote: card.id, revisedAt: '2026-11-02T09:10:00+09:00' } : d)} now={NOW} onBack={() => {}} onReply={() => {}} onDelete={() => {}} onRemoveItem={() => {}} onCallNexo={() => {}} onDone={() => {}} />;
  }
  if (which.startsWith('thread-long')) {
    const said = ['Can you find which counter takes it?', 'The one on the first floor, open until 17:00.', 'And the form?', 'It is on the shelf by the door. I filled a copy.', 'Do they take cards?', 'Only cash.', 'Ok', 'I moved the visit to Thursday.', 'Is Friday possible?', 'Yes, Friday until 16:00.', 'Then Friday', 'Moved to Friday.', 'What do I say there?'];
    const es: Entry[] = [...said, 'Say that you come to pay the registration and hand over the form.\n\nThe amount is ¥18,104, in cash. Phone 075-000-1234 if you are late.\nAddress: 1-2-3 Sample Street, Hillside\n\nThey give a stamped copy. Keep it, because the lab office asks for it in January, and a second copy costs a new visit.'].map((text, i) => ({ id: `m${i}`, by: i % 2 ? 'nexo' : 'eduardo', ts: `2026-10-${17 + i}T10:12:00+09:00`, text }));
    const lc: Card = { id: 'long', status: 'open', for: 'you', type: 'TASK', title: 'Pay the registration at the counter, Friday before 16:00', due: '2026-11-06T15:00:00+09:00', place: 'Building 3', items: [{ id: 'a', text: 'Take the form', done: false }, { id: 'b', text: 'Take cash', done: true }] };
    return <Thread card={lc} entries={which === 'thread-long-one' ? es.slice(-1) : es} drafts={[]} now={NOW} onBack={() => {}} onReply={() => {}} onMove={() => {}} onDone={() => {}} onDelete={() => {}} />;
  }
  if (which === 'thread-call-closed') return <LiveCallPreview card={card} closed />;
  if (which === 'thread-call') {
    // nmxo90hic4u9: a live in-card call, driven here by a stand-in for the responder on his PC.
    return <LiveCallPreview card={card} />;
  }
  if (which === 'thread-call-error' || which === 'thread-call-unreached') {
    const answered = [...ENTRIES, { id: '0003', by: 'eduardo', ts: '2026-10-31T09:40:00+09:00', text: 'Can you send it to her today?' }];
    const call: CardCall = which === 'thread-call-error'
      ? { id: 'k', cardId: card.id, ts: '2026-10-31T09:40:00+09:00', status: 'error', error: 'Nexo took too long. The loop answers this card on its next run.' }
      : { id: 'k', cardId: card.id, ts: '2026-10-31T09:40:00+09:00', status: 'new' };
    return <Thread card={card} entries={answered} drafts={[]} now={new Date('2026-10-31T09:42:00+09:00')} calls={[call]} onBack={() => {}} onReply={() => {}} onCallNexo={() => {}} />;
  }
  if (which === 'checklist-none') {
    const bare: Card = { ...(FIXTURES[3] as Card) };
    return <Thread card={bare} entries={ENTRIES} drafts={[]} now={NOW} onBack={() => {}} onReply={() => {}} onDelete={() => {}} />;
  }
  if (which === 'news' || which === 'news-one') {
    const at = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString();
    const say = (h: number, text: string) => ({ by: 'nexo', text, ts: at(h) });
    const ended = (id: string, h: number, title: string, text: string) => ({ id, status: 'done' as const, for: 'you', type: 'INFO', title, last: say(h, text), askedAt: at(h + 1) });
    const cs: Card[] = [...FIXTURES, { id: 'nw1', status: 'open', for: 'you', type: 'INFO', title: 'Library closes early this week', last: say(3, 'It closes at 17:00 until Friday. Nothing needed from you.') }];
    const answers = [ended('nw2', 1, 'Chore stats now show time', 'Built and live. The minutes are next to each count, per person and per week.'),
      ended('nw3', 20, '¥267 added to the shared list', 'Added. The list now stands at ¥1,419.'), ended('nw4', 26, 'Parcel received', 'Noted on the order card, and the reminder is gone.'), ended('nw5', 40, 'Shift on Sunday confirmed', 'On the calendar, 09:00 to 12:00.')];
    return (<><Today cards={which === 'news' ? cs : FIXTURES} now={NOW} fromCache={false} onDone={() => {}} onLater={() => {}} onCallNexo={() => {}} info={INFO} answered={which === 'news' ? answers : answers.slice(0, 1)} /><TabBar current="today" draftCount={0} /></>);
  }
  if (which === 'join') {
    const cs: Card[] = [...FIXTURES, { id: 'hl', status: 'open', for: 'you', type: 'HOLIDAY', lab: 'confirm', title: 'University break: November Festival', due: '2026-11-02', dueEnd: '2026-11-04' }];
    return (<><Today cards={cs} now={NOW} fromCache={false} onDone={() => {}} onLater={() => {}} onJoin={() => {}} onQuickReply={(c, t) => { console.log(`quick ${c.id}: ${t}`); }} onCallNexo={() => {}} withDraft={new Set(['b'])} info={INFO} /><TabBar current="today" draftCount={0} /></>);
  }
  if (which === 'thread-done') {
    const done: Card = { ...(FIXTURES[2] as Card), status: 'done', doneAt: '2026-11-02T09:30:00+09:00', files: [
      { id: 'q1', name: 'lease-form-signed.pdf', type: 'application/pdf', size: 482_000, viewUrl: 'https://example.org/lease.pdf' },
      { id: 'q2', name: 'residence-card-copy.pdf', type: 'application/pdf', size: 1_900_000 }] };
    return <Thread card={done} entries={ENTRIES} drafts={[]} now={NOW} onBack={() => {}} onReply={() => {}} onReopen={() => {}} />;
  }
  if (which === 'window') {
    return <Thread card={{ ...card, due: '2026-11-05T17:00:00+09:00', dueEnd: '18:00' }} entries={ENTRIES} drafts={[]} now={NOW} onBack={() => {}} onReply={() => {}} onDelete={() => {}} />;
  }
  if (which === 'web-live') return <><WebLive /><TabBar current="web" draftCount={0} /></>;
  if (which.startsWith('web')) return <><WebPreview which={which} /><TabBar current="web" draftCount={2} /></>;
  if (which === 'card-allow') return <Thread card={card} entries={ENTRIES} drafts={[]} now={NOW} onBack={() => {}} onReply={() => {}} waiting={<WebAskStrip kind="allow" text={'Nexo wants to press "Pay now" on shop.example. The ticket for the 5 Nov talk.'} />} />;
  if (which === 'chat-signin') return <Chat msgs={[]} onBack={() => {}} onSend={() => {}} waiting={<WebAskStrip text="Sign in to KULMS." />} />;
  if (which === 'chat-long') return <ChatLong />;
  if (which.startsWith('chat-live')) return <ChatPreview which={which} />;
  if (which.startsWith('builds')) {
    const since = (m: number) => new Date(NOW.getTime() - m * 60_000).toISOString();
    const builds: Build[] = [{ cardId: 'b1', title: 'A map on each trip card', state: 'building', since: since(25) }, { cardId: 'b2', title: 'Search in the notes, with the pictures in them', state: 'queued', since: since(10) }, { cardId: 'b3', title: 'Larger clock', state: 'live', since: since(200), endedAt: since(90) }, { cardId: 'b4', title: 'Colours for the week', state: 'stopped', since: since(300), endedAt: since(240) }];
    return which === 'builds-card' ? <main className="screen"><h1>A map on each trip card</h1>{builds.map((b) => <BuildLine key={b.cardId} build={b} now={NOW} />)}</main>
      : <><Today cards={FIXTURES.slice(0, 1)} now={NOW} fromCache={false} onDone={() => {}} onLater={() => {}} onCallNexo={() => {}} nexo={{ ...WORKING, phase: 'idle', builds }} /><TabBar current="today" draftCount={0} /></>;
  }
  if (which.startsWith('card-live')) return <CardLivePreview which={which} />;
  if (which === 'chat' || which === 'chat-empty') {
    const at = (min: number) => new Date(new Date('2026-11-05T09:00:00+09:00').getTime() + min * 60_000).toISOString();
    const msgs: ChatMsg[] = which === 'chat-empty' ? [] : [
      { id: '1', by: 'you', text: 'What is left today?', ts: at(0), status: 'done' },
      { id: '2', by: 'nexo', text: 'Two things: the bicycle registration at 11:00 (bring your ID card) and the lab seminar at 15:00 in Building 3, room 204.', ts: at(1), route: 'answer' },
      { id: '3', by: 'you', text: 'Add a task: buy stamps, and move the seminar prep to tomorrow', ts: at(3), status: 'done' },
      { id: '4', by: 'nexo', text: 'Done. Details: https://example.org/stamps', ts: at(4), route: 'act', did: ['Added card: Buy stamps', 'Moved Seminar prep to Fri 6 Nov'] },
      { id: '5', by: 'you', text: 'When do I need to leave tomorrow?', ts: at(6), status: 'working', note: 'Checking Google Calendar' },
    ];
    return <Chat msgs={msgs} onBack={() => {}} onSend={() => {}} />;
  }
  if (which === 'wakeq') {
    return <WakeSuggestion cards={[]} now={new Date('2026-11-05T08:10:00+09:00')} wake={{ prefs: { n: 4 }, log: { '2026-11-05': { minutes: 450, basis: 'travel', lead: 90, first: 'Lab meeting with Mori-sensei' } } }} onAnswer={() => {}} />;
  }
  if (which === 'alarm') {
    const evening = new Date('2026-11-04T21:00:00+09:00');
    const cs: Card[] = [{ id: 'x', status: 'open', for: 'you', title: 'Lab meeting with Mori-sensei', due: '2026-11-05T09:30', place: 'North campus' }];
    return <WakeSuggestion cards={cs} now={evening} wake={{ prefs: { leadTravel: 75, n: 4 } }} />;
  }
  if (which.startsWith('upcoming-')) {
    return (<><Upcoming cards={agendaCards(which.slice(9))} now={AGENDA_NOW} onDone={() => {}} onLater={() => {}} onAdd={() => {}} /><TabBar current="upcoming" draftCount={0} /></>);
  }
  if (which === 'upcoming') {
    return (<><Upcoming cards={FIXTURES} now={NOW} onDone={() => {}} /><TabBar current="upcoming" draftCount={DRAFTS.length} /></>);
  }
  if (which === 'settings') {
    return (<><SettingsScreen uid="preview" settings={{ theme: 'auto', compact: false, start: 'today', sky: 'subtle', study: 30, desk: 'one' }} onSettings={() => {}} onSleep={() => {}} /><TabBar current="browse" draftCount={DRAFTS.length} /></>);
  }
  if (which === 'browse') {
    const usage = { fiveHour: { pct: 11.6, resetsAt: new Date(Date.now() + 3 * 3600e3).toISOString() }, sevenDay: { pct: 78.2, resetsAt: new Date(Date.now() + 27 * 3600e3).toISOString() }, asOf: new Date(Date.now() - 3 * 60e3).toISOString(), error: null };
    return (<><Browse uid="preview" usage={usage} cards={FIXTURES} memos={4} /><TabBar current="browse" draftCount={DRAFTS.length} /></>);
  }
  if (which === 'money') {
    const month = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Tokyo' }).slice(0, 7);
    return (<><Money onAdd={() => {}} onToggle={() => {}} onEdit={() => {}} onRepeat={() => {}} onSeed={() => {}} allocations={[
      { id: '1', label: 'Groceries', amount: 35000, done: true, month, tag: 'home' },
      { id: '2', label: 'Rent and utilities', amount: 20000, done: true, month },
      { id: '3', label: 'Mia (debt)', amount: 5500, done: false, month, tag: 'Mia' },
      { id: '4', label: 'Motorcycle lessons', amount: 11000, done: false, month, recurring: false },
      { id: '6', label: 'Lunches', amount: 4000, done: false, month },
      { id: '7', label: 'Gym', amount: 3000, done: false, month, dismissed: 'forever', recurring: false },
      { id: '5', label: 'Old', amount: 9000, done: true, month: '2026-09' }]}
      onDismiss={() => {}} onRestore={() => {}}
      onLog={() => {}} onAddItem={() => {}} onReceipt={() => {}} onUndo={() => {}} onDeleteReceipt={() => {}} onAttachReceipt={async () => {}} watchPhotos={(_id, on) => { on([{ id: 'p1', thumb: PHOTO }]); return () => {}; }}
      market={{ items: [{ id: 'a', name: 'Rice' }, { id: 'b', name: 'Eggs' }, { id: 'c', name: 'Milk' }], log: [{ id: 'l1', itemId: 'a', name: 'Rice', ts: new Date(Date.now() - 3 * 3_600_000).toISOString() }, { id: 'l2', itemId: 'a', name: 'Rice', ts: new Date(Date.now() - 2 * 86_400_000).toISOString() }] }}
      receipts={[{ id: 'r1', amount: 299, cat: 'food', vendor: 'Shop (milk cocoa)', needsCheck: 'The total is cut off at the bottom.', ts: new Date().toISOString(), files: [{ id: 'p1', name: 'receipt.jpg', viewUrl: 'https://example.org' }] }, { id: 'r2', amount: 299, cat: 'food', vendor: 'Shop (milk cocoa)', ts: new Date().toISOString() }, { id: 'r3', amount: 439, cat: 'food', vendor: 'Shop (granola)', ts: new Date().toISOString() }, { id: 'r4', amount: 120, cat: 'supplies', vendor: 'Daiso (bag)', ts: new Date().toISOString() }]} /><TabBar current="browse" draftCount={0} /></>);
  }
  if (which === 'notes') {
    return (<><Notes two={two} onKeep={() => {}} onDelete={() => {}} onCard={() => {}} memos={[
      { id: 'a', text: 'Try the gradient trick from the OFDFT paper on the small system first.', tags: ['research'], ts: '2026-11-03T10:00:00Z' },
      { id: 'b', text: 'Kanji for medicine words come up in every lecture: drill them.', tags: ['japan', 'study'], ts: '2026-11-02T10:00:00Z' },
      { id: 'c', text: 'Ask about the second seminar slot.', tags: ['research'], ts: '2026-11-01T10:00:00Z' },
      { id: 'd', text: 'Buy a thicker coat before December.', tags: [], ts: '2026-10-30T10:00:00Z' }]} /><TabBar current="browse" draftCount={0} /></>);
  }
  if (which === 'new' || which === 'new-seen') {
    if (which === 'new-seen') window.localStorage.setItem('nexo-new-seen:preview', '2026-12-24T20:00'); else window.localStorage.removeItem('nexo-new-seen:preview');
    return (<><WhatsNew uid="preview" /><TabBar current="browse" draftCount={0} /></>);
  }
  if (which === 'shelf') {
    return (<><Shelf
      done={[{ id: 'x1', status: 'done', for: 'you', title: 'Renew the library card' }, { id: 'x2', status: 'done', for: 'you', title: 'Pay the electricity bill' }]}
      closed={[{ id: 'P-011', status: 'closed', topic: 'Driving test day logistics' }]}
      resources={[{ id: 'a', kind: 'deck', title: 'Whiteboard, one slide', url: 'https://example.org/deck', note: 'The version for the meeting.' }, { id: 'b', kind: 'file', title: 'Residence card scan', url: '/home/me/docs/card.pdf' }, { id: 'c', kind: 'link', title: 'Old link', url: 'https://example.org', archived: true }]}
      onAdd={() => {}} onArchive={() => {}} onClearDone={() => {}} /><TabBar current="browse" draftCount={0} /></>);
  }
  if (which.startsWith('money-splits')) {
    // Owner's Shared money with two splits Mia asked for (one dated last month) and one malformed: Confirm adds a line here.
    const fx = kajiFixture();
    const now = Date.now();
    const splits = [
      { id: 'ga-1', kind: 'moneySplit' as const, state: 'pending' as const, amount: 3480, text: 'Dinner at the izakaya', paidBy: 'b', owes: 'a', by: 'b', at: now - 26 * 3_600_000, guestAction: 'x1' },
      { id: 'ga-2', kind: 'moneySplit' as const, state: 'pending' as const, amount: 1200, text: 'Train tickets to Nara', paidBy: 'a', owes: 'b', by: 'b', at: now - 2 * 3_600_000, guestAction: 'x2' },
      { id: 'ga-3', kind: 'moneySplit' as const, state: 'pending' as const, amount: 500, text: 'Laundry', paidBy: 'b', owes: 'b', by: 'b', at: now - 3_600_000, guestAction: 'x3' },
    ];
    const ledger = [{ id: 'l1', at: now - 50 * 3_600_000, by: 'a', paidBy: 'a', amount: 2400, text: 'Groceries', kind: 'expense' as const }];
    return (<main className="screen kaji"><MoneyScreen data={fx.data} lang={(which.endsWith('-es') ? 'es' : 'en')} preview={ledger} previewSplits={splits} /></main>);
  }
  if (which.startsWith('money-view')) return <MoneyPreview which={which} />;
  if (which === 'money-guest') {
    // A household member's Money (GuestMoney): her own list, his market and household receipts to read.
    const month = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Tokyo' }).slice(0, 7);
    const fx = kajiFixture();
    return (<main className="screen kaji"><MoneyTab data={{ ...fx.data, me: 'b' }} lang="en" preview={[]} mine={<Money onAdd={() => {}} onToggle={() => {}} onEdit={() => {}} onRepeat={() => {}} onSeed={() => {}} onDismiss={() => {}} onRestore={() => {}}
      allocations={[{ id: 'g1', label: 'Phone', amount: 3000, done: false, month }, { id: 'g2', label: 'Gym', amount: 5000, done: true, month }]}
      embedded market={{ items: [{ id: 'x', name: 'Leche' }], log: [] }} receipts={[]} onLog={() => {}} onAddItem={() => {}} onReceipt={() => {}}
      shared={{ title: "Alex's market and receipts", market: { items: [{ id: 'a', name: 'Rice' }, { id: 'b', name: 'Eggs' }, { id: 'c', name: 'Milk' }], log: [{ id: 'l1', itemId: 'a', name: 'Rice', ts: new Date(Date.now() - 3 * 3_600_000).toISOString() }] }, receipts: [{ id: 'r1', amount: 1840, cat: 'food', vendor: 'Fresco', ts: new Date().toISOString(), lines: [{ name: 'Rice 5kg', amount: 1580 }, { name: 'Eggs', amount: 260 }] }, { id: 'r4', amount: 330, cat: 'supplies', vendor: 'Daiso (oil coagulant)', ts: new Date().toISOString() }] }} />} /></main>);
  }
  if (which === 'money-all') {
    const rs = Array.from({ length: 30 }, (_, i) => ({ id: `m${i}`, amount: 200 + i * 10, cat: i % 3 ? 'food' : 'transport', vendor: `Shop ${i}`, ts: new Date(Date.now() - i * 3_600_000).toISOString() }))
      .concat([{ id: 'o1', amount: 18104, cat: 'fees', vendor: 'Dojo fee', ts: '2026-10-05T10:00:00+09:00' }]);
    return (<><Money onAdd={() => {}} onToggle={() => {}} onEdit={() => {}} onRepeat={() => {}} onSeed={() => {}} allocations={[]} receipts={rs} onReceipt={() => {}} /><TabBar current="browse" draftCount={0} /></>);
  }
  if (which === 'nexolane-relays') {
    const lane: Card[] = [{ id: 'n2', status: 'open', for: 'nexo', title: 'Look up the carrier for the lens parcel', last: { by: 'nexo', text: 'Checking the carrier site now', ts: '2026-11-02T10:00:00+09:00' } }];
    return (<><Today cards={lane} now={NOW} fromCache={false} onDone={() => {}} onLater={() => {}} onCallNexo={() => {}} lane="nexo"
      answeredRelays={[{ id: 'P-017', target: 'Perplexity', mode: 'Pro Search', status: 'answered', topic: 'Delta learning uncertainty', prompt: 'P-017\n\nWhat is delta learning?', response: 'Delta learning trains a model on the difference between two levels of theory.' }]} /><TabBar current="browse" draftCount={0} /></>);
  }
  if (which === 'drafts-modify') {
    // Live edits (nmwx1kxvbox9): d1 already has a proposal; any other draft answers a press after a second, like the helper.
    const ds = DRAFTS.filter((d) => d.id === 'd1' || d.id === 'd2');
    const subs = new Map<string, (r: EditRequest | null) => void>();
    const d1 = ds[0]?.text ?? '';
    const ready: EditRequest = { status: 'ready', text: d1, instructions: '1. Say Monday 10:00\n2. Add the room number', at: new Date().toISOString(),
      result: d1.replace('on Monday morning', 'on Monday at 10:00'),
      items: [{ n: 1, instruction: 'Say Monday 10:00', status: 'applied', note: 'Changed "Monday morning" to "Monday at 10:00".' },
        { n: 2, instruction: 'Add the room number', status: 'needs', note: 'The room number is not in the draft or your list; give it and apply again.' }] };
    return (<><Drafts asked={{ id: 'd1' }} drafts={ds} cards={FIXTURES} onCopied={() => {}} onSent={() => {}} onDiscard={() => {}} onSend={() => {}} onEdit={(d, t) => { console.log(`edit ${d.id}: ${t}`); }} onRevise={() => {}} onAnswer={() => {}}
      watchEdits={(id, on) => { subs.set(id, on); on(id === 'd1' ? ready : null); return () => subs.delete(id); }}
      onAskEdits={async (d, list) => { const at = new Date().toISOString(); subs.get(d.id)?.({ status: 'working', text: d.text ?? '', instructions: list, at });
        window.setTimeout(() => subs.get(d.id)?.({ status: 'ready', text: d.text ?? '', instructions: list, at, result: `${d.text ?? ''} Thank you again for organising it.`, items: [{ n: 1, instruction: list.slice(0, 60), status: 'applied', note: 'Added a closing thanks.' }] }), 1000); }}
      onClearEdits={(id) => subs.get(id)?.(null)} /><TabBar current="drafts" draftCount={2} /></>);
  }
  if (which === 'drafts-day' || /^drafts-(open|more)-/.test(which)) return <><DraftsPreview two={two} which={which} cards={FIXTURES} thumbs={[{ id: 'f1', thumb: svgThumb('#4a7') }]} /><TabBar current="drafts" draftCount={7} /></>;
  if (which === 'drafts-ja') {
    // A Japanese draft carries its English below the copyable text (nmx6zjri8dzd); the second one was edited after it was translated.
    const ds: Draft[] = [
      { id: 'j1', status: 'drafted', to: ['office@example.jp'], subject: 'Re: 書類の件', text: '佐藤様\n\nご連絡ありがとうございます。月曜日の午前中に書類を持参いたします。\nよろしくお願いいたします。', translation: 'Dear Sato-san,\n\nThank you for your message. I will bring the documents on Monday morning.\nBest regards.' },
      { id: 'j2', status: 'drafted', to: ['studio@example.jp'], subject: 'Re: 土曜日', text: '承知しました。土曜日に伺います。', translation: 'Understood.', translationOutdated: true, editedAt: new Date(Date.now() - 600_000).toISOString(), editedBy: 'eduardo' },
    ];
    return (<><Drafts asked={{ id: 'j1' }} drafts={ds} cards={[]} onCopied={() => {}} onSent={() => {}} onDiscard={() => {}} onSend={() => {}} onEdit={() => {}} onRevise={() => {}} onAnswer={() => {}} /><TabBar current="drafts" draftCount={2} /></>);
  }
  if (which === 'drafts-meta') {
    const ds: Draft[] = [
      { id: 'x1', status: 'drafted', contact: '075-123-4567 (Dr Ishii clinic)', subject: 'Call about the appointment', text: 'Hello, I would like to move my appointment to Friday.', editedAt: new Date(Date.now() - 3_600_000).toISOString(), revisedAt: new Date(Date.now() - 7_200_000).toISOString() },
      { id: 'x2', status: 'needs-info', topic: 'Reply about the studio shift', need: 'which Saturday you can cover', answeredAt: new Date(Date.now() - 1_800_000).toISOString() },
      { id: 'x3', status: 'sent', to: ['a@example.org'], subject: 'Re: Old thing', text: 'x', sentAt: '2026-10-20T10:00:00+09:00', sentBy: 'nexo' },
    ];
    return (<><Drafts asked={{ id: 'x1' }} drafts={ds} cards={[]} onDetach={() => {}} onAttachExisting={() => {}} onUpload={async () => {}} onCopied={() => {}} onSent={() => {}} onDiscard={() => {}} onSend={() => {}} onEdit={() => {}} onRevise={() => {}} onAnswer={() => {}} /><TabBar current="drafts" draftCount={2} /></>);
  }
  if (which === 'nexolane') {
    const mk = (id: string, title: string, last: string, extra: Partial<Card> = {}): Card => ({ id, status: 'open', for: 'nexo', title, last: { by: 'nexo', text: last, ts: '2026-11-02T10:00:00+09:00' }, ...extra });
    const lane: Card[] = [
      mk('n1', 'Which studio shift do you want to swap?', 'Shall I offer Tuesday or Saturday?'),
      mk('n2', 'Look up the carrier for the lens parcel', 'Checking the carrier site now'),
      mk('n3', 'Bicycle registration paperwork', 'Booked. Nothing is needed from you.'),
      mk('n4', 'Library fine', 'Waiting for the office to confirm', { due: '2026-11-20' }),
    ];
    return (<><Today cards={lane} now={NOW} fromCache={false} onDone={() => {}} onLater={() => {}} onCallNexo={() => {}} lane="nexo" /><TabBar current="browse" draftCount={0} /></>);
  }
  if (which === 'asleep') {
    return (<><NexoShell status={{ ...WORKING, phase: 'idle', startedAt: null, cards: [], total: 0, answered: 0, sleepUntil: new Date(Date.now() + 5 * 3_600_000).toISOString() }} /><TabBar current="today" draftCount={DRAFTS.length} /></>);
  }
  if (which === 'working' || which === 'slow' || which === 'queued' || which === 'failed') {
    const st: NexoStatus = which === 'queued' ? { ...WORKING, phase: 'queued', startedAt: null, queuedAt: new Date(Date.now() - 20_000).toISOString(), answered: 0, cards: WORKING.cards.map((c) => ({ ...c, answered: false })) }
      : which === 'slow' ? { ...WORKING, startedAt: new Date(Date.now() - 13 * 60_000).toISOString(), answered: 0, cards: WORKING.cards.map((c) => ({ ...c, answered: false })) }
      : which === 'failed' ? { phase: 'idle', startedAt: null, queuedAt: null, cards: [], total: 0, answered: 0, lastOutcome: 'failed', lastEndedAt: new Date(Date.now() - 5 * 60_000).toISOString() }
      : WORKING;
    return (<><NexoShell status={st} /><TabBar current="today" draftCount={DRAFTS.length} /></>);
  }
  // The real screens under it, to press their own search buttons: find-closed-browse, find-closed-shelf
  if (which === 'find-closed-browse' || which === 'find-closed-shelf') return <FindPreview which={which} cards={FIXTURES} drafts={DRAFTS} now={NOW} behind={<PreviewApp route={which.slice(12)} />} />;
  if (which === 'find' || which.startsWith('find-')) return <FindPreview which={which} cards={FIXTURES} drafts={DRAFTS} now={NOW} />;
  if (which === 'receipt') {
    const receipt = { id: 'sandi', amount: 1459, cat: 'food', vendor: 'サンディ 北駅店', ts: '2026-11-05T18:42:00+09:00', subtotal: 1351, taxTotal: 108, paid: 10000, change: 8541, files: [{ id: 'p1', name: 'receipt.jpg', thumb: PHOTO }],
      lines: [
        { name: '袋代', amount: 10, tax: 10 },
        { name: 'プリマロースハム', qty: 3, unit: 139, amount: 417, tax: 8, item: 'Jamón' },
        { name: 'スライスチーズ', qty: 3, unit: 139, amount: 417, tax: 8, item: 'Queso' },
        { name: 'とろけるスライスC', qty: 2, unit: 139, amount: 278, tax: 8, item: 'Queso' },
        { name: 'パリパリバー', amount: 229, tax: 8, item: 'Helado' }] };
    return (<><Money onAdd={() => {}} onToggle={() => {}} onEdit={() => {}} onRepeat={() => {}} onSeed={() => {}} allocations={[]} receipts={[receipt, { id: 'r2', amount: 299, cat: 'food', vendor: 'Shop (milk cocoa)', ts: '2026-11-04T12:00:00+09:00' }]}
      onAttachReceipt={async () => {}} watchPhotos={(_id, on) => { on([{ id: 'p1', thumb: PHOTO }]); return () => {}; }} /><TabBar current="browse" draftCount={0} /></>);
  }
  if (which === 'add-photos') {
    const mk = (name: string, c: string) => new File([`<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" fill="${c}"/><rect x="22" y="14" width="52" height="68" fill="#fff"/></svg>`], name, { type: 'image/svg+xml' });
    return (<><Today cards={FIXTURES} now={NOW} fromCache={false} onDone={() => {}} onLater={() => {}} onCallNexo={() => {}} /><AddSheet onAdd={() => {}} onClose={() => {}} initialFiles={[mk('receipt-1.svg', '#b9c4d6'), mk('receipt-2.svg', '#c9d6b9')]} /></>);
  }
  if (which === 'share') {
    const pic = new File(['x'], 'IMG_2041.jpg', { type: 'image/jpeg' });
    return (<><Today cards={FIXTURES} now={NOW} fromCache={false} onDone={() => {}} onLater={() => {}} onCallNexo={() => {}} /><ShareSheet shared={{ text: 'Menu https://example.org/menu', files: [pic, pic] }} cards={FIXTURES} busy="" onNew={() => {}} onAttach={() => {}} onClose={() => {}} /></>);
  }
  if (which === 'toast') {
    return (<><Today cards={FIXTURES} now={NOW} fromCache={false} onDone={() => {}} onLater={() => {}} onCallNexo={() => {}} /><ToastHost /><ToastFire /><TabBar current="today" draftCount={0} /></>);
  }
  if (which.startsWith('sheets-')) {
    // N4: real open/close state for the sheets on <dialog>, and Done with unsent drafts. Card 'b' has two, 'c' gets one.
    const one: Draft = { id: 'd9', linkedNote: 'c', status: 'drafted', to: ['seminar-office@example.org'], subject: 'Re: Seminar room', text: 'I will be there at 15:00.' };
    return <SheetPreview which={which} cards={FIXTURES} drafts={[...DRAFTS, one]} now={NOW} />;
  }
  if (which === 'outbox-failed' || which === 'outbox-wait') {
    const at = isoLocal(new Date(NOW.getTime() - 25 * 60_000));
    const info = which === 'outbox-wait' ? { waiting: 1, oldestAt: at, oldestCard: 'b', held: 'tick' } : { failed: [{ cardId: 'b', kind: 'reply', at }], failedCount: 1 };
    return (<><OutboxLine info={info} now={NOW.getTime()} /><Today cards={FIXTURES} now={NOW} fromCache={false} onDone={() => {}} onLater={() => {}} onCallNexo={() => {}} /><TabBar current="today" draftCount={0} /></>);
  }
  if (which.startsWith('voice')) return <VoicePreview which={which} />;
  if (which.startsWith('add-read')) {
    const TEXT: Record<string, string> = {
      'add-read': 'Draft the poster at South campus tomorrow 3 to 4pm !1', 'add-read-clash': 'Coffee with Ana at Blue Door today 14:00 for 45 min',
      'add-read-ja': '明日の15時から16時半まで中央図書館で打ち合わせ 至急', 'add-read-es': 'Llevar la bici al taller el viernes a las 10 y media, urgente',
      'add-read-long': 'Visit the exhibition at Municipal Museum of Contemporary Glass and Ceramics on 12 Jan 10:00-12:30 for nexo',
    };
    try { window.localStorage.removeItem('nexo-draft-add'); } catch { /* storage blocked */ }
    return (<><Upcoming cards={agendaCards('')} now={AGENDA_NOW} onDone={() => {}} /><AddSheet cards={agendaCards('')} initialText={TEXT[which] ?? ''}
      onAdd={(c) => { ((window as unknown as { __added?: unknown[] }).__added ??= []).push(c); }} onClose={() => {}} /></>);
  }
  if (which === 'add') {
    return (<><Today cards={FIXTURES} now={NOW} fromCache={false} onDone={() => {}} onLater={() => {}} onCallNexo={() => {}} /><AddSheet onAdd={() => {}} onClose={() => {}} /></>);
  }
  if (which === 'drafts') {
    return (
      <>
        <Drafts drafts={DRAFTS} cards={FIXTURES} onDetach={() => {}} onAttachExisting={() => {}} onUpload={async () => {}} watchPics={(_id, on) => { on([{ id: 'f1', thumb: svgThumb('#4a7') }, { id: 'f2', thumb: svgThumb('#57a') }]); return () => {}; }} onCopied={() => {}} onSent={() => {}} onDiscard={() => {}} onSend={() => {}} onEdit={() => {}} onRevise={() => {}} onAnswer={() => {}} onMailCheck={() => {}} onRecipients={() => {}} />
        <TabBar current="drafts" draftCount={DRAFTS.length} />
      </>
    );
  }
  return (
    <>
      <Today cards={FIXTURES} now={NOW} fromCache={false} onDone={() => {}} onLater={() => {}} onReady={() => {}} onDiscard={() => {}} onCallNexo={() => {}} withDraft={new Set(['b'])} waiting={3} info={INFO}
        relays={[{ id: 'P-016', target: 'Perplexity', mode: 'Pro Search', status: 'open', topic: 'Visa renewal: which documents and where', prompt: 'P-016\n\nWhat documents does a status extension need in Kyoto?' }]} />
      <TabBar current="today" draftCount={DRAFTS.length} />
    </>
  );
}

/** Today with a fixed status and a fixed clock, so each state can be rendered. */
function NexoShell({ status }: { status: NexoStatus }) {
  return <Today cards={FIXTURES} now={new Date('2026-11-02T12:00:00+09:00')} fromCache={false} onDone={() => {}} onLater={() => {}} onCallNexo={() => {}} waiting={4} nexo={status} />;
}

function SleepFeedbackPreview() {
  const rec: SleepRec = { night: '2026-11-05', bed: isoLocal(new Date('2026-11-05T23:44:31+09:00')), wake: isoLocal(new Date('2026-11-06T07:12:00+09:00')), rating: 4, factors: { screen: true, caffeine: true }, note: '' };
  return <SleepFeedback rec={rec} wakeLog={{ minutes: 430, basis: 'travel', lead: 90 }} onSave={() => {}} onClose={() => {}} />;
}

/** Two toasts on mount: an Undo after Done, and a plain one above it. */
function ToastFire() {
  useEffect(() => {
    const id = window.setTimeout(() => { flash('Marked done', 'ok', { label: 'Undo', run: () => { (window as unknown as { __undo?: number }).__undo = 1; flash('Reopened'); } }); flash('Copied'); }, 0);
    return () => window.clearTimeout(id);
  }, []);
  return null;
}

/** The household on its first day (`-empty`: nothing logged, planned, counted or bought) or with very long names (`-long`). */
function kajiVariant(which: string): ReturnType<typeof kajiFixture> {
  const fx = kajiFixture();
  if (which.endsWith('-empty')) return { ...fx, data: { ...fx.data, log: [], plan: [], unplaced: [], survey: {}, presence: {}, away: {}, food: [], estimates: {} } };
  if (!which.endsWith('-long')) return fx;
  const long = 'Bartholomew-Alexandrina';
  return { ...fx, data: { ...fx.data, members: fx.data.members.map((m) => ({ ...m, name: m.uid === 'b' ? long : m.name })), house: { ...fx.data.house, names: { ...fx.data.house.names, b: long } },
    tasks: fx.data.tasks.map((x) => ({ ...x, names: { ...x.names, en: `${x.names.en}, and everything else that belongs to it in the kitchen and the hallway` } })) } };
}

/** Shared chore timers, invented: `kaji-today-en-timer` (both timing), `-paused` (mine paused, theirs without a chore), `-other` (only theirs). */
function previewTimers(which: string): TimerDoc[] {
  const now = Date.now(), min = 60_000;
  const one = (uid: string, taskId: string, ago: number, paused?: number): TimerDoc => ({ id: `timer-${uid}`, kind: 'kaji-timer', uid, v: 1, runs: { r1: { taskId, createdAt: now - ago * min, startedAt: now - ago * min, pausedAt: paused === undefined ? null : now - paused * min, changedAt: now - ago * min, device: 'phone-demo' } } });
  if (which.endsWith('-timer')) return [one('a', 'platos', 12), one('b', 'aspirar', 8)];
  if (which.endsWith('-paused')) return [one('a', 'aspirar', 75, 5), one('b', '', 95, 3)];
  if (which.endsWith('-forgot')) return [one('a', 'platos', 26 * 60 + 10)];
  if (which.endsWith('-forgotopen')) return [one('a', '', 26 * 60 + 10)];
  if (which.endsWith('-slow')) return [one('a', 'platos', 75)];
  if (which.endsWith('-other')) return [one('b', 'aspirar', 8)];
  return [];
}

/** Two weeks of invented nights for the two of them, for Kaji > Sleep. */
function previewSleep(): SharedNight[] {
  const out: SharedNight[] = [];
  for (let k = 1; k <= 20; k++) {
    const d = new Date(Date.parse('2026-11-20T12:00:00+09:00') - k * 86_400_000);
    const night = d.toISOString().slice(0, 10);
    const nxt = new Date(d.getTime() + 86_400_000).toISOString().slice(0, 10);
    out.push(toShared('a', { night, bed: `${night}T23:${String(10 + (k * 7) % 45).padStart(2, '0')}:00+09:00`, wake: `${nxt}T0${8 + (k % 2)}:${String((k * 13) % 60).padStart(2, '0')}:00+09:00`, rating: 3 }, 1));
    if (k % 4 !== 0) out.push(toShared('b', { night, bed: `${night}T22:${String(30 + (k * 5) % 29).padStart(2, '0')}:00+09:00`, wake: `${nxt}T07:${String((k * 11) % 60).padStart(2, '0')}:00+09:00`, rating: 4 }, 1));
  }
  return out;
}
