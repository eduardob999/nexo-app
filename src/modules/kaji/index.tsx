import { CardsComing } from '../../CardsComing';
import { Diag } from '../../Diag';
import { tellAll, told } from '../../refused';
import { kept } from '../../kept';
import { screenNow } from './view';
import { addMoves, applyMoves, loadMoves, storeMoves, type Move } from './moves';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { countScreen } from '../../cards';
import type { ModuleProps } from '../types';
import { estimateFor } from './adapt';
import { suggestFor } from './board';
import { currentTasks, secondOf } from './catalog';
import { AwardsScreen } from './AwardsScreen';
import { type Award, inReach, restDaysOf } from './awards';
import { seasonTotals } from './burden';
import { seasonOf } from './cycles';
import { BalanceScreen } from './BalanceScreen';
import { ChoresScreen } from './ChoresScreen';
import type { FoodDoc } from './food';
import { FoodScreen } from './FoodScreen';
import { HistoryScreen } from './HistoryScreen';
import { ListsScreen } from './ListsScreen';
import { HousingScreen } from './HousingScreen';
import { MoneyTab } from './MoneyScreen';
import { t } from './i18n';
import { wantsMoney } from '../../useHash';
import { DEFAULT_SETTINGS, type Interval, type Lang, type LogEvent, type PlannedItem, type Settings, type TaskType } from './model';
import { oldDeclines, plan as makePlan, type Unplaced } from './planner';
import { SettingsScreen } from './SettingsScreen';
import { StatsScreen } from './StatsScreen';
import { SleepTab } from './SleepTab';
import './nav.css';
import type { SharedNight } from './sharedsleep';
import { useSharedSleep } from './useSharedSleep';
import { Setup } from './Setup';
import { backHome, goOut, openSpan, type Presence } from './home';
import { watchAwards, closeSeason, addNotToday, clearAway, createHousehold, invite, join, logEvent, members as membersOf, rateEvent, sendAsk, undoLog, restoreLog, saveSettings, saveSurvey, changePlan, replan, saveTask, setAway, setPresence,
  watchAwayDocs, watchBusy, watchHousehold, watchLog, watchMyHousehold, watchNotToday, watchPlan, watchFood, adjustPortions, saveDish, saveReserve, watchSettings, watchSurvey, watchSwaps, watchTasks,
  type BusyDoc, type HouseholdDoc, type NotToday, type PlanDoc, type Swap } from './store';
import { dayKey, MIN } from './time';
import { finishRun } from './timerstore';
import { TodayScreen } from './TodayScreen';
import type { KajiActions, KajiData } from './ui';
import { WeekScreen } from './WeekScreen';

export { kajiManifest } from './manifest';

type Tab = 'today' | 'week' | 'history' | 'balance' | 'stats' | 'sleep' | 'chores' | 'lists' | 'money' | 'house' | 'awards' | 'food' | 'more';
/**
 * The top row. His words, 2026-12-15 (nmxnw94wgzmm): "Merge the [Today] and the board tabs on Kaji, set the history to another [tab]
 * instead." So Today carries the week board under its own list, and History opens from More. 'week' and 'history' stay valid values
 * so an old link or a preview still lands somewhere.
 */
// House moved to Legacy, under More (his words, 2026-12-20, nmxvvsfzn2d8: "the house feature of Kaji was so inefficient that it was
// never used! Let's move it to legacy"). Its data and screen are kept; only the tab is gone. Stats is new the same day.
// Leisure left the row (his words, 2026-12-21, nmxwz7p9isfl: "the leisure tab in kaji is very useless, keep what you need from it to
// yourself"). leisure.ts and the free-games feed stay for Nexo; nothing they logged is deleted. Eight tabs, two even rows (nav.css).
// Awards came out of More (his words, 2026-12-23, nmxyrste1m3r: "place them at somewhere more accessible, not so nested"). Nine tabs, three even rows.
// Food is new on 2026-12-23 (PM/projects/kaji-menus.md). Ten tabs, two even rows.
const TABS: Tab[] = ['today', 'food', 'balance', 'stats', 'awards', 'sleep', 'chores', 'lists', 'money', 'more'];

/** The tab an address names, or null when it names none (`#/kaji`, a join link, another screen). */
export function tabInHash(hash: string): Tab | null {
  const k = /^#\/kaji\/([a-z]+)(?:\/|$)/.exec(hash)?.[1];
  return k && ([...TABS, 'week', 'history', 'house'] as string[]).includes(k) ? (k as Tab) : null;
}

/** Kaji is English only. */
export function initialLang(): Lang {
  return 'en';
}

/** The screens, with no Firebase in them: the live module and the preview both feed this. */
export function KajiView({ data, actions, lang, link, tab: forced, onOpen, sleep = [], previewLists, previewLedger, previewAsks, previewHousing }: { data: KajiData; actions: KajiActions; lang: Lang; onLang?: (l: Lang) => void; link: string; tab?: Tab; onOpen?: (part: string) => void; sleep?: SharedNight[]; previewLists?: { lists: import('./store').KList[]; items: import('./store').KItem[] }; previewLedger?: import('./ledger').LedgerEntry[]; previewAsks?: import('./asks').Ask[]; previewHousing?: import('./housing').HAny[] }) {
  const [tab, setTab] = useState<Tab>(() => forced ?? tabInHash(window.location.hash) ?? (wantsMoney() ? 'money' : 'today'));
  // every Kaji tab opened is counted (PM/nexo/usage.py): a tab is a feature, and counting only the whole Kaji screen is why the weekly
  // report never saw that House was not used (his words, 2026-12-20, nmxvvsfzn2d8)
  useEffect(() => { onOpen?.(`kaji/${tab}`); }, [tab, onOpen]);
  // #/kaji/<tab> opens that tab, also while Kaji is already on screen (the search links to every tab).
  useEffect(() => {
    const on = () => { const k = tabInHash(window.location.hash); if (k) setTab(k); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return (
    <main className="screen kaji">
      <header className="top"><div><span className="kicker">KAJI</span><h1>{t(lang, 'kajiSub')}</h1></div></header>
      <div className="seg kaji-tabs kaji-nav" role="tablist" style={{ '--kaji-cols': 5 } as React.CSSProperties}>
        {TABS.map((k) => {
          const on = tab === k || (k === 'today' && tab === 'week') || (k === 'more' && (tab === 'history' || tab === 'house'));
          return <button key={k} role="tab" aria-pressed={on} onClick={() => setTab(k)} style={{ textTransform: 'none' }}>{t(lang, k)}</button>;
        })}
      </div>
      {tab === 'today' || tab === 'week' ? <TodayScreen data={data} actions={actions} lang={lang} onFood={() => setTab('food')} {...(previewAsks ? { askPreview: previewAsks } : {})} /> : null}
      {tab === 'today' || tab === 'week' ? <><h2 className="kaji-week-head">{t(lang, 'thisWeek')}</h2><WeekScreen data={data} lang={lang} actions={actions} merged /></> : null}
      {tab === 'history' ? <><div className="kaji-more-nav"><button type="button" className="chip-btn" onClick={() => setTab('more')}>{t(lang, 'backToMore')}</button></div><HistoryScreen data={data} actions={actions} lang={lang} /></> : null}
      {tab === 'food' ? <FoodScreen data={data} actions={actions} lang={lang} /> : null}
      {tab === 'awards' ? <AwardsScreen data={data} lang={lang} /> : null}
      {tab === 'balance' ? <BalanceScreen data={data} lang={lang} /> : null}
      {tab === 'stats' ? <StatsScreen data={data} lang={lang} /> : null}
      {tab === 'sleep' ? <SleepTab data={data} shared={sleep} /> : null}
      {tab === 'chores' ? <ChoresScreen data={data} actions={actions} lang={lang} /> : null}
      {tab === 'lists' ? <ListsScreen data={data} lang={lang} {...(previewLists ? { preview: previewLists } : {})} /> : null}
      {tab === 'money' ? <MoneyTab data={data} lang={lang} {...(previewLedger ? { preview: previewLedger } : {})} /> : null}
      {tab === 'house' ? <div className="kaji-more-nav"><button type="button" className="chip-btn" onClick={() => setTab('more')}>{t(lang, 'backToMore')}</button></div> : null}
      {tab === 'house' ? <HousingScreen data={data} actions={actions} lang={lang} {...(previewHousing ? { preview: previewHousing } : {})} /> : null}
      {tab === 'more' ? <><div className="kaji-more-nav"><button type="button" className="chip-btn" onClick={() => setTab('history')}>{t(lang, 'moreHistory')}</button></div><SettingsScreen data={data} actions={actions} lang={lang} link={link} />
        <h2 className="group-title">{t(lang, 'legacy')}</h2><p className="mut kaji-line">{t(lang, 'legacyAbout')}</p>
        <div className="kaji-more-nav"><button type="button" className="chip-btn" onClick={() => setTab('house')}>{t(lang, 'openHouse')}</button></div></> : null}
    </main>
  );
}

/** Everything the planner needs, kept live, and the plan written back whenever it changes. */
export function useKaji(uid: string): { hid: string | null | undefined; data: KajiData | null; actions: KajiActions | null } {
  const [hid, setHid] = useState<string | null | undefined>(undefined);
  const [house, setHouse] = useState<HouseholdDoc | null>(null);
  const [storedTasks, setTasks] = useState<TaskType[]>([]);
  const [log, setLog] = useState<LogEvent[]>([]);
  const [survey, setSurvey] = useState<Record<string, Record<string, number>>>({});
  const [stored, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [awards, setAwards] = useState<Award[]>([]);
  // days off come from the used prizes, so the balance and the planner read them without anything extra being saved
  const settings = useMemo<Settings>(() => ({ ...stored, restDays: restDaysOf(awards) }), [stored, awards]);
  const [awayDocs, setAwayDocs] = useState<Record<string, Presence>>({});
  // the planner's away-until map and the Go out / Back home presses come from the same documents
  const away = useMemo(() => Object.fromEntries(Object.entries(awayDocs).map(([u, d]) => [u, d.until ?? 0])), [awayDocs]);
  const spans = useRef(awayDocs);
  spans.current = awayDocs;
  const [busy, setBusy] = useState<BusyDoc | null>(null);
  const [planDoc, setPlanDoc] = useState<PlanDoc | null>(null);
  const [planFresh, setPlanFresh] = useState(false);
  const [swaps, setSwaps] = useState<Swap[]>([]);
  const [notToday, setNotToday] = useState<NotToday[]>([]);
  const [food, setFood] = useState<FoodDoc[] | undefined>(undefined);
  const [slot, setSlot] = useState(() => Math.floor(Date.now() / (5 * MIN)));
  useEffect(() => watchMyHousehold(uid, setHid), [uid]);
  useEffect(() => { const i = window.setInterval(() => setSlot(Math.floor(Date.now() / (5 * MIN))), 60_000); return () => window.clearInterval(i); }, []);
  useEffect(() => {
    if (!hid) return undefined;
    const subs = [watchHousehold(hid, setHouse), watchTasks(hid, setTasks), watchLog(hid, setLog), watchSurvey(hid, setSurvey), watchSettings(hid, setSettings), watchAwayDocs(hid, setAwayDocs),
      watchBusy(hid, setBusy), watchPlan(hid, (p, fresh) => { setPlanDoc(p); setPlanFresh(fresh); }), watchSwaps(hid, setSwaps), watchNotToday(hid, setNotToday), watchAwards(hid, setAwards), watchFood(hid, setFood)];
    return () => subs.forEach((u) => u());
  }, [hid]);

  const members = useMemo(() => membersOf(house), [house]);
  // chores stored before a change in the seed are brought up to date on screen at once, and written back once by the owner (with a history line)
  const tasks = useMemo(() => currentTasks(storedTasks, secondOf(members)), [storedTasks, members]);
  const migrated = useRef(new Set<string>());
  useEffect(() => {
    if (!hid || !house || house.members[uid] !== 'owner') return;
    tasks.forEach((x) => {
      const before = storedTasks.find((y) => y.id === x.id);
      // an edited chore is written with its old self for the history line; a chore the split added (2026-12-20) is written as new
      if (x !== before && !migrated.current.has(x.id)) { migrated.current.add(x.id); void saveTask(hid, uid, x, before); }
    });
  }, [hid, house, uid, tasks, storedTasks]);
  const estimates = useMemo(() => Object.fromEntries(tasks.map((x) => [x.id, estimateFor(x, log, survey, members)])), [tasks, log, survey, members]);
  // A season that has ended is added up once, twenty seconds after opening so everything it is worked out from is here.
  const counted = useRef({ tasks, estimates, members, settings });
  counted.current = { tasks, estimates, members, settings };
  const last = seasonOf(seasonOf(slot * 5 * MIN).start - 1);
  const [lastStart, lastEnd, loaded] = [last.start, last.end, tasks.length > 0 && members.length > 0];
  useEffect(() => {
    if (!hid || !loaded || !inReach(lastStart, Date.now())) return undefined;
    const key = `kaji-season-${hid}-${lastStart}`;
    try { if (localStorage.getItem(key)) return undefined; } catch { /* storage blocked: asked again next time */ }
    const i = window.setTimeout(() => {
      closeSeason(hid, lastStart, lastEnd, (l) => { const c = counted.current; return seasonTotals(l, c.tasks, c.estimates, c.members, lastStart, c.settings); })
        .then(() => { try { localStorage.setItem(key, '1'); } catch { /* as above */ } }, (e: unknown) => console.warn('[kaji season]', e));
    }, 20_000);
    return () => window.clearTimeout(i);
  }, [hid, loaded, lastStart, lastEnd]);
  const existing = useRef<PlannedItem[]>([]);
  // Moves made here that the server does not have yet, on top of its plan.
  const [moves, setMoves] = useState<Move[]>([]);
  useEffect(() => { if (hid) setMoves((m) => addMoves(loadMoves(hid, Date.now()), m)); }, [hid]);
  const week = useMemo(() => applyMoves(planDoc?.items ?? [], moves), [planDoc, moves]);
  existing.current = week;
  const planAt = useRef<number | undefined>(undefined);
  planAt.current = planDoc?.at;
  const [again, setAgain] = useState(0);
  const [computed, setComputed] = useState<{ items: PlannedItem[]; unplaced: Unplaced[]; planning?: boolean }>({ items: [], unplaced: [], planning: true });
  const lastSaved = useRef('');
  /** What someone moved by hand, on either phone: it is shown at once, not at the next five minutes. */
  const pins = useMemo(() => week.filter((i) => i.pinned).map((i) => `${i.id} ${i.uid} ${i.start}`).sort().join('|'), [week]);
  const count = week.length;
  useEffect(() => {
    if (!hid || !house || tasks.length === 0 || members.length === 0) return undefined;
    const handle = window.setTimeout(() => {
      const now = slot * 5 * MIN;
      const busyBy: Record<string, Interval[]> = busy?.events ?? {};
      const today = dayKey(now);
      const declines = oldDeclines(swaps);
      const out = makePlan({ now, horizonDays: 7, tasks, members, estimates, log, busy: busyBy, existing: existing.current, settings, awayUntil: away, presence: awayDocs, notToday: notToday.filter((n) => n.day >= today), declines });
      setComputed({ items: out.items, unplaced: out.unplaced });
      const sig = JSON.stringify(out.items.map((i) => [i.id, i.uid, i.start, i.end, i.pinned ? 1 : 0]));
      // Worked out from an old copy, it is only shown: written, it would undo what the other phone changed since.
      if (planFresh && !moves.length && sig !== lastSaved.current && sig !== JSON.stringify(existing.current.map((i) => [i.id, i.uid, i.start, i.end, i.pinned ? 1 : 0]))) {
        lastSaved.current = sig;
        const redo = () => { lastSaved.current = ''; };
        replan(hid, uid, planAt.current, out.items).then((ok) => { if (!ok) { redo(); setAgain((n) => n + 1); } }, redo);
      }
    }, 1200);
    return () => window.clearTimeout(handle);
  }, [hid, house, tasks, members, estimates, log, busy, settings, away, awayDocs, swaps, notToday, slot, uid, planFresh, pins, count, moves.length, again]);

  const sending = useRef(false);
  useEffect(() => {
    if (!hid || !planFresh || !moves.length || sending.current) return;
    sending.current = true;
    const rest = () => setMoves((all) => { const left = all.filter((m) => !moves.includes(m)); storeMoves(hid, left); return left; });
    changePlan(hid, uid, (items) => applyMoves(items, moves)).then((p) => { sending.current = false; setPlanDoc(p); rest(); }, (e: unknown) => {
      sending.current = false;
      const code = (e as { code?: string }).code;
      if (code === 'permission-denied' || code === 'invalid-argument') rest(); else console.warn('[kaji move]', code);
    });
  // `slot` tries again every five minutes while the signal comes and goes.
  }, [hid, uid, planFresh, moves, slot]);

  const forBonus = useRef({ log, tasks, members, plan: computed.items });
  forBonus.current = { log, tasks, members, plan: computed.items };

  const actions = useMemo<KajiActions | null>(() => {
    if (!hid) return null;
    // On the screen at once and kept on this phone; the effect above puts it on the server's plan.
    const change = (more: Move[]) => setMoves((all) => { const next = addMoves(all, more); storeMoves(hid, next); return next; });
    return tellAll<KajiActions>({
      logDone: async (taskId, minutes, r, o) => {
        const f = forBonus.current;
        const bonus = o?.at === undefined && suggestFor(taskId, Date.now(), f.log, f.tasks, f.members, f.plan)?.uid === uid;
        const at = o?.run?.at ?? o?.at ?? Date.now();
        const main: Omit<LogEvent, 'id'> = { ...(bonus ? { bonus } : {}), taskId, uid, kind: 'done', at, minutes, planned: o?.planned ?? false, ...(o?.start !== undefined ? { start: o.start } : {}), ...(o?.custom ? { custom: o.custom.slice(0, 80) } : {}), ...(r.effort ? { effort: r.effort } : {}), ...(r.dislike ? { dislike: r.dislike } : {}), ...(r.enjoyment ? { enjoyment: r.enjoyment } : {}), ...(r.note?.trim() ? { note: r.note.trim().slice(0, 500) } : {}) };
        // a bundled chore done in the same go is logged as done by the same person, so its frequency and the balance stay right
        const riders = (o?.with ?? []).map((w): Omit<LogEvent, 'id'> => ({ taskId: w.taskId, uid, kind: 'done', at, minutes: w.minutes, planned: true, ...(o?.start !== undefined ? { start: o.start } : {}) }));
        // all sent at once: with no signal a write is only confirmed later, and waiting for the first would lose the others
        if (o?.run) await finishRun(hid, uid, o.run.id, [main, ...riders], o.run.end);
        else await kept(told(Promise.all([main, ...riders].map((e) => logEvent(hid, e)))));
      },
      rate: async (id, r) => rateEvent(hid, id, r),
      undo: async (id) => undoLog(hid, id),
      restoreLog: async (e) => restoreLog(hid, e),
      notToday: async (item) => addNotToday(hid, uid, item.taskId, dayKey(item.start)),
      reschedule: async (item, start, reason, note, toUid) => {
        change([{ id: item.id, to: { uid: toUid ?? item.uid, start, end: start + (item.end - item.start) } }]);
        await kept(logEvent(hid, { taskId: item.taskId, uid, kind: 'rescheduled', at: Date.now(), minutes: 0, planned: true, plannedStart: item.start, newStart: start, ...(reason ? { reason } : {}), ...(note ? { note: note.slice(0, 200) } : {}) }));
      },
      dismiss: async (item, reason, note) => {
        change([{ id: item.id }]);
        await kept(logEvent(hid, { taskId: item.taskId, uid, kind: 'dismissed', at: Date.now(), minutes: 0, planned: true, plannedStart: item.start, reason, ...(note ? { note: note.slice(0, 200) } : {}) }));
      },
      move: async (item, to, start) => change([{ id: item.id, to: { uid: to, start, end: start + (item.end - item.start) } }]),
      saveTask: async (task, before) => saveTask(hid, uid, task, before),
      saveSettings: async ({ restDays: _days, ...s }) => saveSettings(hid, uid, s, stored),
      saveSurvey: async (a) => saveSurvey(hid, uid, a),
      setAway: async (until) => (until === null ? clearAway(hid, uid, openSpan(spans.current, uid, Date.now())) : setAway(hid, uid, until, openSpan(spans.current, uid, Date.now()))),
      setPresence: async (who, out) => { await kept(setPresence(hid, who, out ? goOut(Date.now(), settings) : backHome(Date.now()), openSpan(spans.current, who, Date.now()))); },
      invite: async (email) => invite(hid, email, uid),
      foodAdjust: async (dishId, place, delta, current) => adjustPortions(hid, dishId, place, delta, current),
      foodSave: async (dishId, patch) => saveDish(hid, dishId, patch),
      foodReserve: async (n) => saveReserve(hid, n),
      ask: async (kind, text, when) => kept(sendAsk(hid, { kind, text, when, by: uid, byName: membersOf(house).find((m) => m.uid === uid)?.name ?? '' })),
      // finishing a run another device finished first is refused on purpose, so logDone speaks for itself
    }, ['ask', 'invite', 'logDone']);
  }, [hid, uid, settings, stored, house]);

  const data = useMemo<KajiData | null>(() => (hid && house && members.length ? {
    hid, me: uid, house, members, tasks, log, survey, settings, away, presence: awayDocs, busy: busy?.events ?? {}, plan: computed.items, unplaced: computed.unplaced, ...(computed.planning ? { planning: true } : {}), estimates, now: screenNow(slot * 5 * MIN, log, Date.now()), ...(food ? { food } : {}),
  } : null), [hid, house, members, tasks, log, survey, settings, away, awayDocs, busy, computed, estimates, slot, uid, food]);
  return { hid, data, actions };
}

export function KajiModule({ uid, openId }: ModuleProps) {
  const openPart = useCallback((part: string) => { void countScreen(uid, part).catch(() => {}); }, [uid]);
  const { hid, data, actions } = useKaji(uid);
  const sleep = useSharedSleep(hid, uid);
  const [, redraw] = useState(0);
  // Often only while loading, for the line that says what it waits for. Drawing a loaded Kaji again is heavy on a phone, and
  // twice a minute is enough for its times.
  const loading = !data;
  useEffect(() => { const i = window.setInterval(() => redraw((n) => n + 1), loading ? 2_000 : 30_000); return () => window.clearInterval(i); }, [loading]);
  const lang = initialLang();
  const joinHid = openId?.startsWith('join-') ? openId.slice(5) : null;
  const link = hid ? `${window.location.origin}${window.location.pathname}#/kaji/join-${hid}` : '';
  if (hid === undefined) return <main className="screen"><CardsComing what="chores" /><Diag /></main>;
  // A household is known but its documents have not arrived: that is loading, never the place to create a second household.
  if (hid && (!data || !actions)) {
    return <main className="screen"><CardsComing what="chores" /><Diag more={`household ${hid}`} /></main>;
  }
  if (!hid || !data || !actions) {
    return (
      <main className="screen kaji">
        <header className="top"><div><span className="kicker">KAJI</span><h1>{t(lang, 'kajiSub')}</h1></div></header>
        <Setup lang={lang} defaultName="" joinHid={hid ? null : joinHid}
          onCreate={async (name, me) => { await createHousehold(uid, name, me, lang); }}
          onJoin={async (h, me) => { await join(uid, h, me, lang); window.location.hash = '#/kaji'; }} />
        <Diag />
      </main>
    );
  }
  return <KajiView data={data} actions={actions} lang={lang} link={link} onOpen={openPart} sleep={sleep} />;
}
