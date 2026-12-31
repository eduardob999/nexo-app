import { AddButtons } from '../AddButtons';
import { useState } from 'react';
import type { TodayInfo } from '../strip';
import { TabBar } from '../TabBar';
import { Today } from '../Today';
import type { DepartStore } from '../Depart';
import { withLate, type DepartDoc, type LateRoute } from '../departure';
import { tomorrowDue } from '../overdue';
import type { Card, Relay } from '../types';

/** Today at one moment each: `now-trip`, `now-going`, `now-event`, `now-assign`, `now-alarm`, `now-overdue`, `now-calm`, `now-todo`, `now-empty`. All invented. */
const on = (hm: string, day = '2026-11-05') => `${day}T${hm}:00+09:00`;
const c = (id: string, title: string, over: Partial<Card>): Card => ({ id, title, status: 'open', for: 'you', type: 'TASK', ...over });

const trip = c('t', 'Class at the north campus', {
  type: 'TRIP', due: on('13:10'), place: 'North campus, Building 3',
  bring: [{ t: 'Student card', got: true }, { t: 'Laptop and charger' }, { t: 'Signed form' }],
  plan: {
    from: 'Lab', to: 'North campus', know: ['The shuttle stops running at 18:30'],
    out: { leave: '13:10', arrive: '13:52', options: [
      { id: 'a', start: '13:10', leave: '13:18', arrive: '13:52', pick: true, steps: [{ kind: 'walk', from: 'Lab', to: 'Hillside', start: '13:10', min: 8 }, { kind: 'train', from: 'Hillside', to: 'North Gate', board: '13:18', alight: '13:44', line: 'River Line', platform: '1' }, { kind: 'walk', to: 'North campus', min: 8 }] },
      { id: 'b', start: '13:25', leave: '13:33', arrive: '14:07', late: true, steps: [{ kind: 'walk', from: 'Lab', to: 'Hillside', start: '13:25', min: 8 }, { kind: 'train', from: 'Hillside', to: 'North Gate', board: '13:33', alight: '13:59', line: 'River Line' }] }] },
    back: { leave: '18:00', arrive: '18:45' },
  },
});
const lecture = c('l', 'Materials lecture', { type: 'CLASS', due: on('14:00'), dueEnd: '15:30', place: 'Building 3, room 204', last: { by: 'nexo', text: 'Join at https://example.zoom.us/j/123', ts: on('09:00') } });
const report = c('r', 'Lecture report on catalysis', { type: 'ASSIGNMENT', due: on('17:00'), entryCount: 3, last: { by: 'nexo', text: 'The draft is in Fude. Two requirements are not ticked yet.', ts: on('09:00') } });
const later = c('r2', 'Homework set 24', { type: 'ASSIGNMENT', due: on('12:00', '2026-11-12') });
const mail = c('m', 'Supervisor asks for the meeting summary', { alarm: true, due: on('21:00'), entryCount: 1 });
const rent = c('p', 'Pay the rent at the counter', { prio: 'high', due: on('10:00', '2026-11-04'), place: 'Corner store', keyFacts: [{ label: 'Amount', value: '¥40,000' }] });
const group = c('g', 'Group meeting', { type: 'MEETING', due: on('16:00'), dueEnd: '17:00', place: 'Room 301' });
const shop = c('s', 'Buy a bicycle light', { due: on('19:00'), place: 'Station mall' });
const any = c('n', 'Send Mia the commuter pass steps', { due: '2026-11-05' });
const ahead = c('w', 'Ward office, residence form', { due: on('11:00', '2026-11-07'), bring: [{ t: 'Residence card' }] });
const behind = [c('o1', 'Return the library book about crystal growth', { due: '2026-11-03' }), c('o2', 'Buy tape', { due: on('18:00', '2026-11-04'), entryCount: 2, last: { by: 'nexo', text: 'The shop closes at 20:00.', ts: on('09:00') } }), c('o3', 'Seminar', { type: 'CLASS', due: on('13:00', '2026-11-04') })];
const asks = [c('q1', 'Where to pay the bill', { type: 'QUESTION', ask: 'Where will you pay it?', askOptions: { mode: 'single', options: ['Post office', 'Convenience store'] }, last: { by: 'nexo', text: 'Both take it until Friday.', ts: on('09:00') } }), c('q2', 'Lab tour days', { type: 'QUESTION', ask: 'Which days can you do the lab tour?', askOptions: { mode: 'multi', options: ['Mon', 'Tue', 'Wed afternoon'] }, last: { by: 'nexo', text: 'They have three days free.', ts: on('09:00') } })];
const news = c('i', 'Lab cleaning day', { type: 'INFO', due: '2026-11-05' });

const STATES: Record<string, [string, Card[]]> = {
  trip: ['12:45', [trip, lecture, report, later, shop, any, ahead]],
  going: ['13:30', [trip, lecture, report, shop]],
  late: ['13:17', [trip, lecture, report, shop]],
  latewait: ['13:17', [trip, lecture, report, shop]],
  lateroutes: ['13:17', [trip, lecture, report, shop]],
  latefail: ['13:17', [trip, lecture, report, shop]],
  event: ['13:48', [lecture, report, later, group, shop, any]],
  assign: ['12:30', [report, later, mail, group, shop, any, ahead, trip].filter((x) => x !== trip)],
  tripday: ['09:00', [trip, lecture, report, shop]],
  alarm: ['12:30', [mail, later, shop, any]],
  overdue: ['12:30', [rent, later, shop, any]],
  late2: ['12:30', [later, ...behind, shop, any]],
  asks: ['12:30', asks],
  calm: ['12:30', [group, later, shop, any, ahead, news]],
  todo: ['20:30', [any, later, ahead]],
  empty: ['10:00', [ahead]],
  nothing: ['10:00', []],
};

/** `now-late`: past the leaving time. `now-latewait`, `now-lateroutes`, `now-latefail`: the same after a tap, as the PC answers. */
const leg = (kind: 'walk' | 'train', from: string, to: string, a: string, b: string, line = '') => (kind === 'walk'
  ? { kind, from, to, start: a, end: b, min: Number(b.slice(3)) - Number(a.slice(3)) + (Number(b.slice(0, 2)) - Number(a.slice(0, 2))) * 60 }
  : { kind, from, to, board: a, alight: b, line });
const MAP = 'https://www.google.com/maps/dir/?api=1&destination=Hall';
const LATE: LateRoute[] = [
  { id: 'd1', start: '13:18', leave: '13:18', arrive: '14:15', lateMin: 23, txt: '', fare: 710, pay: 470, map: MAP, steps: [leg('walk', 'Lab', 'Hillside', '13:18', '13:26'), leg('train', 'Hillside', 'Bridge', '13:26', '13:38', '京阪宇治線'), leg('train', 'Bridge', 'North', '13:44', '14:03', '京都市営烏丸線'), leg('walk', 'North', 'North campus', '14:03', '14:15')] },
  { id: 'd2', start: '13:18', leave: '13:18', arrive: '14:19', lateMin: 27, txt: '', fare: 590, pay: 230, map: MAP, steps: [leg('walk', 'Lab', 'Hillside', '13:18', '13:26'), leg('train', 'Hillside', 'Third Avenue', '13:26', '13:51', '京阪本線特急'), leg('train', 'Third Avenue', 'Campus gate', '13:56', '14:17', '京都市営バス 37号系統'), leg('walk', 'Campus gate', 'North campus', '14:17', '14:19')] },
  { id: 'd3', start: '13:30', leave: '13:30', arrive: '14:36', lateMin: 44, txt: '', fare: 360, pay: 0, map: MAP, steps: [leg('walk', 'Lab', 'Hillside', '13:30', '13:38'), leg('train', 'Hillside', 'Third Avenue', '13:38', '14:01', '京阪本線特急'), leg('walk', 'Third Avenue', 'North campus', '14:01', '14:36')] },
];
const depart = (which: string, take: (c: Card, o: LateRoute) => void): DepartStore => {
  let put: (d: DepartDoc | null) => void = () => {};
  const d = (over: Partial<DepartDoc>): DepartDoc => ({ status: 'looking', at: new Date().toISOString(), from: '13:17', due: '13:52', ...over });
  return {
    watch: (_, set) => { put = set; set(which === 'latewait' ? d({}) : which === 'lateroutes' ? d({ status: 'ready', options: LATE }) : which === 'latefail' ? d({ status: 'asked', at: new Date(Date.now() - 20_000).toISOString() }) : null); return () => {}; },
    ask: () => { put(d({})); setTimeout(() => put(d({ options: LATE.slice(0, 1) })), 900); setTimeout(() => put(d({ status: 'ready', options: LATE })), 2000); },
    take: (c, o) => { put(null); take(c, o); },
  };
};

const pop = (from: number, to: number) => Array.from({ length: 24 }, (_, h) => (h >= from && h < to ? 70 : 10));
const info = (wet: boolean): TodayInfo => ({
  updated: on('12:00'),
  weather: { place: 'Hillside', now: { temp: 12, text: 'partly cloudy' }, days: [
    { date: '2026-11-05', text: 'cloudy', min: 6, max: 14, sunset: '16:58', h: { feels: Array.from({ length: 24 }, (_, h) => 5 + (h % 9)), pop: wet ? pop(17, 20) : pop(0, 0) } },
    { date: '2026-11-06', text: 'rain', min: 8, max: 12, rain: 75 }] },
  transit: [{ line: '本線', status: '平常運転', ok: true }],
  nextFree: { start: '2026-11-07', name: 'Saturday', kind: 'weekend' },
});
const relay: Relay = { id: 'P-016', target: 'Perplexity', mode: 'Pro Search', status: 'open', topic: 'Visa renewal: which documents and where', prompt: 'P-016\n\nWhat documents does a status extension need?' };

export function NowPreview({ which }: { which: string }) {
  const [hm, start] = STATES[which] ?? STATES['calm']!;
  const [cards, setCards] = useState(start);
  const [done, setDone] = useState<Card[]>(['a', 'b', 'd'].map((id) => c(id, id, { status: 'done', doneAt: on('08:30') })));
  const patch = (id: string, f: (x: Card) => Card) => setCards((l) => l.map((x) => (x.id === id ? f(x) : x)));
  const [store] = useState(() => depart(which, (x, o) => patch(x.id, (y) => ({ ...y, plan: { ...y.plan, out: { ...y.plan?.out, options: withLate(y.plan?.out, o), selected: o.id as string, dueArrive: '13:52' } } }))));
  return (
    <>
      <Today depart={store} key={done.length} cards={cards} now={new Date(on(hm))} fromCache={false} onLater={() => {}} onTomorrow={(cs) => cs.forEach((x) => patch(x.id, (y) => ({ ...y, due: tomorrowDue(y, new Date(on(hm))) })))} onReady={() => {}} onDiscard={() => {}} onQuickReply={() => {}} onJoin={() => {}} onFude={() => {}} onCallNexo={() => {}}
        info={which === 'nothing' ? null : info(which !== 'empty')} relays={which === 'assign' ? [relay] : []} waiting={which === 'event' ? 3 : 0}
        finished={which === 'nothing' ? [] : done}
        onDone={(x) => { setCards((l) => l.filter((y) => y.id !== x.id)); setDone((l) => [...l, { ...x, status: 'done', doneAt: on(hm) }]); }}
        onBring={(x, i, got) => patch(x.id, (y) => ({ ...y, bring: (y.bring ?? []).map((b, k) => (k === i ? { ...b, got } : b)) }))}
        onTripSelect={(x, side, id) => patch(x.id, (y) => ({ ...y, plan: { ...y.plan, [side]: { ...y.plan?.[side], ...(id ? { selected: id } : {}) } } }))} />
      <AddButtons onAdd={() => {}} onVoice={() => {}} onPhotos={() => {}} />
      <TabBar current="today" draftCount={0} />
    </>
  );
}
