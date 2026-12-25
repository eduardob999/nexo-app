import { ConfirmButton } from '../../ConfirmButton';
import { kept } from '../../kept';
import { useEffect, useState } from 'react';
import { askRates, maturity, drifted, shouldAsk } from './adapt';
import { t } from './i18n';
import type { Lang, LogEvent, PlannedItem, TaskType } from './model';
import { AskButton } from './AskSheet';
import { DoItNow } from './ActionSheet';
import { isActionAsk, previewActions, type ActionAsk } from './actions';
import type { StoredAsk } from './asks';
import { requestUndo, sendAction, watchAsks, type KList } from './store';
import { alsoDone } from './also';
import { removeDone } from './remove';
import { HowLongSheet, KindSheet, LogSheet, RateSheet } from './Sheets';
import { customTask, eventFromTimer, isOpenTimer, OPEN_TASK, type Kind } from './quicklog';
import { DismissSheet, RescheduleSheet } from './MoveSheets';
import { FoodAsk } from './FoodAsk';
import { counted } from './food';
import { FoodStrip } from './FoodStrip';
import { HomeStrip } from './HomeStrip';
import { capMinutes, isStartEcho, logIdOf } from './sharedtimer';
import { clockText, elapsedMin, endAt, forgottenAfter, recentAnswers, spanText, type Running } from './timer';
import { useTimer } from './useTimer';
import { bundleSplit, nexoPick, swapItem } from './planner';
import { clockLabel } from './time';
import type { KajiActions, KajiData, Ratings } from './ui';
import { latestSwap, memberColor, recentDone, swapButtonState, taskName, todayFor, withNames as withLabel } from './view';

type Flow = { step: 'minutes'; task: TaskType; item: PlannedItem | null; start?: number; est?: number } | { step: 'rate'; task: TaskType; item: PlannedItem | null; minutes: number } | { step: 'timed'; task: TaskType; item: PlannedItem | null; minutes: number; logged: number; run: string } | { step: 'forgot'; task: TaskType; item: PlannedItem | null; run: Running; end: number; ran: number; choices: number[]; custom?: string; isNew?: boolean } | { step: 'log' } | { step: 'kind'; run: Running; end: number } | { step: 'later'; task: TaskType; event: LogEvent; minutes?: number } | { step: 'reschedule'; task: TaskType; item: PlannedItem } | { step: 'dismiss'; task: TaskType; item: PlannedItem } | null;

/** How many finished chores Today shows before the rest is folded. */
const RECENT_SHOWN = 4;

/** `askPreview` marks the preview harness: asks are invented and nothing is written. `actionPreview` picks which invented guest actions
 * show ('off' is tonight's truth: the backend switch is off). */
export function TodayScreen({ data, actions, lang, rand = Math.random, askPreview, actionPreview = 'off', previewLists, onFood }: { data: KajiData; actions: KajiActions; lang: Lang; rand?: () => number; askPreview?: StoredAsk[]; actionPreview?: 'off' | 'on'; previewLists?: KList[]; onFood?: () => void }) {
  const timer = useTimer(data.hid, data.me, data.log, data.timers);
  const { running, others: othersTiming } = timer;
  const [, setTick] = useState(0);
  const [flow, setFlow] = useState<Flow>(null);
  const [undo, setUndo] = useState<{ id: string; label: string } | null>(null);
  const [sendingSwap, setSendingSwap] = useState<string | null>(null);
  const [swapErr, setSwapErr] = useState(false);
  const [menu, setMenu] = useState<string | null>(null);
  const [allDone, setAllDone] = useState(false);
  const owner = data.members.find((m) => data.house.members[m.uid] === 'owner');
  const guest = !!owner && owner.uid !== data.me;
  const [asks, setAsks] = useState<StoredAsk[]>(() => (askPreview ? [...previewActions(actionPreview, Date.now(), data.me, data.members.find((m) => m.uid === data.me)?.name), ...askPreview] : []));
  const [pendingIds, setPendingIds] = useState<Set<string>>(() => new Set());
  // One listener on her own asks, for the request list and the actions both; none at all for the owner.
  useEffect(() => (askPreview || !guest ? undefined : watchAsks(data.hid, data.me, setAsks)), [askPreview, guest, data.hid, data.me]);
  const actionAsks = asks.filter(isActionAsk).sort((a, b) => b.at - a.at);
  const sendAct = async (a: ActionAsk) => {
    setPendingIds((s) => new Set(s).add(a.id));
    const done = () => setPendingIds((s) => { const n = new Set(s); n.delete(a.id); return n; });
    if (askPreview) {
      // Preview only: play the server's part with invented timing, so the renders show each step. Nothing is written.
      setAsks((xs) => [a, ...xs]);
      window.setTimeout(done, 500);
      window.setTimeout(() => setAsks((xs) => xs.map((x) => (x.id === a.id && isActionAsk(x) ? { ...x, result: actionPreview === 'off' ? { ok: false, at: Date.now(), code: 'disabled', message: '', undoable: false, waiting: true } : { ok: true, at: Date.now(), code: `ok.${a.action.type}`, message: '', undoable: true } } : x))), 1500);
      return;
    }
    try { await sendAction(data.hid, a); } finally { done(); }
  };
  const undoAct = async (id: string) => {
    if (askPreview) {
      const now = Date.now();
      setAsks((xs) => xs.map((x) => (x.id === id && isActionAsk(x) ? { ...x, undo: { requestedAt: now }, state: 'new' } : x)));
      window.setTimeout(() => setAsks((xs) => xs.map((x) => (x.id === id && isActionAsk(x) ? { ...x, result: x.result?.ok && !x.result.waiting ? { ok: true, at: Date.now(), code: 'undone', message: '', undoable: false, undoneAt: Date.now() } : { ok: false, at: Date.now(), code: 'nothing_to_undo', message: '', undoable: false } } : x))), 1200);
      return;
    }
    await kept(requestUndo(data.hid, id));
  };
  // the clock on screen moves by itself; nothing is written while a timer runs
  const every = running ? (running.pausedAt === undefined ? 1000 : 0) : othersTiming.length ? 20_000 : 0;
  useEffect(() => {
    if (!every) return undefined;
    const i = window.setInterval(() => setTick((n) => n + 1), every);
    return () => window.clearInterval(i);
  }, [every]);
  useEffect(() => {
    if (!undo) return undefined;
    const i = window.setTimeout(() => setUndo(null), 8000);
    return () => window.clearTimeout(i);
  }, [undo]);

  const byId = new Map(data.tasks.map((x) => [x.id, x]));
  const mine = todayFor(data.plan, data.me, data.log, data.now);
  const others = data.members.filter((m) => m.uid !== data.me);
  const theirs = others.flatMap((m) => todayFor(data.plan, m.uid, data.log, data.now).map((i) => ({ i, m })));
  // a request still shown to me only while its chore is still planned for the person who asked (a re-plan can change the id, so it is matched by chore and time too)
  const openSwaps = data.swaps.filter((s) => s.state === 'open' && s.toUid === data.me && swapItem(data.plan, s)?.uid === s.fromUid);
  const withNames = (i: PlannedItem) => withLabel(i, byId, lang, t(lang, 'withWord'));
  const nameOf = (uid: string) => data.members.find((m) => m.uid === uid)?.name ?? '';
  /** The other person who may do this chore: the one a swap can be asked of. */
  const swapTarget = (task: TaskType) => others.find((m) => !task.who?.length || task.who.includes(m.uid));
  const askSwap = async (item: PlannedItem, to: string) => {
    setSendingSwap(item.id); setSwapErr(false); setMenu(null);
    try { await actions.askSwap(item, to); setUndo({ id: '', label: `${taskName(byId.get(item.taskId), lang, item.taskId)} · ${t(lang, 'swapSent')} ${nameOf(to)}` }); } catch { setSwapErr(true); }
    setSendingSwap(null);
  };
  const nexoSlot = (item: PlannedItem) => nexoPick({ now: Math.max(Date.now(), data.now), horizonDays: 7, tasks: data.tasks, members: data.members, estimates: data.estimates, log: data.log, busy: data.busy, existing: data.plan, settings: data.settings, awayUntil: data.away, presence: data.presence }, item);

  const start = (item: PlannedItem) => timer.start(item.taskId, item.id);
  const startOpen = () => timer.start(OPEN_TASK);
  /** Logged the moment he presses Finish, so nothing is lost if the form is never filled in; the form then adds to that same entry. */
  const finishTimed = (r: Running, end: number, task: TaskType, item: PlannedItem | null, custom?: string, isNew?: boolean, said?: number) => {
    const ran = elapsedMin(r.start, end);
    if (said === undefined) {
      // Forgotten: ask how long it took first. The timer runs on until that is answered, so closing the question loses nothing.
      const est = data.estimates[task.id];
      const planned = custom || isNew ? null : item ? Math.round((item.end - item.start) / 60_000) : Math.round(est && est.n ? est.meanMin : task.priorMinutes);
      const most = forgottenAfter(data.log, task.id, planned === null ? null : item ? planned : task.priorMinutes);
      if (ran > most) {
        const usual = planned === null ? [15, 30, 60] : recentAnswers(data.log, task.id, planned).filter((m) => m <= most);
        setFlow({ step: 'forgot', task, item, run: r, end, ran, choices: ran <= 360 ? [...usual, ran] : usual, ...(custom ? { custom } : {}), ...(isNew ? { isNew } : {}) });
        return;
      }
    }
    const minutes = capMinutes(said ?? ran);
    if (isNew) void actions.saveTask({ ...task, priorMinutes: minutes });       // not waited for: with no signal it is only confirmed later
    const split = bundleSplit(item, minutes);
    void actions.logDone(task.id, capMinutes(split.main), {}, { planned: item !== null, start: r.start, ...(custom ? { custom } : {}), ...(split.with.length ? { with: split.with.map((w) => ({ ...w, minutes: capMinutes(w.minutes) })) } : {}), run: timer.finish(r) })
      .catch(() => timer.refused(r));      // finished on another device first: that entry stands, and the form still adds to it
    if (custom) setUndo({ id: '', label: `${custom} · ${minutes} ${t(lang, 'minutes')}` });
    else setFlow({ step: 'timed', task, item, minutes, logged: minutes, run: r.run as string });       // he asked: finishing a timed chore always opens the form
  };
  const usual = (task: TaskType) => { const est = data.estimates[task.id]; return capMinutes(Math.round(est && est.n ? est.meanMin : task.priorMinutes)); };
  /** Chores ticked under the comment: each at its usual time, counted as planned when it was on his list today. */
  const logAlso = (tasks: TaskType[], at?: number) => tasks.forEach((x) => void actions.logDone(x.id, usual(x), {}, at === undefined ? { planned: mine.some((i) => i.taskId === x.id) } : { planned: false, at }).catch(() => {}));
  const alsoOf = (task: TaskType, at = data.now) => (note: string | undefined) => alsoDone(note, data.tasks, task.id, data.log, data.me, at);
  const amend = (f: { task: TaskType; item: PlannedItem | null; minutes: number; logged: number; run: string }, r: Ratings) => {
    setFlow(null);
    const changed = f.minutes !== f.logged;
    const split = bundleSplit(f.item, f.minutes);
    if (changed || r.effort || r.dislike || r.enjoyment || r.note?.trim()) void actions.rate(logIdOf(f.run), { ...r, ...(changed ? { minutes: capMinutes(split.main) } : {}) }).catch(() => {});
    if (changed) split.with.forEach((w) => void actions.rate(logIdOf(f.run, w.taskId), { minutes: capMinutes(w.minutes) }).catch(() => {}));
    setUndo({ id: '', label: taskName(f.task, lang) });
  };
  const kindPicked = (k: Kind, r: Running, end: number) => {
    setFlow(null);
    const { custom } = eventFromTimer(r, end, data.me, k);
    if (custom !== undefined) { finishTimed(r, end, customTask(custom), null, custom); return; }
    if (k.kind === 'custom') return;
    const task = k.kind === 'new' ? k.task : byId.get(k.taskId);
    if (!task) return;
    finishTimed(r, end, task, null, undefined, k.kind === 'new');
  };

  const finish = (task: TaskType, item: PlannedItem | null, timed?: Running | null) => {
    if (timed) { if (!isStartEcho(timed, timer.now())) finishTimed(timed, endAt(timed, timer.now()), task, item); return; }
    const est = data.estimates[task.id];
    const mat = est ? maturity(est, task, data.log, data.now) : 'new';
    const rates = askRates(mat, drifted(data.log, task.id), task, data.settings);
    // a wash that carried the sink: the planned length of both is the guess, and the split happens on commit
    const both = item?.with?.length ? Math.round((item.end - item.start) / 60000) : undefined;
    if (task.mode === 'measured' && shouldAsk(rates.timer, rand)) { setFlow({ step: 'minutes', task, item, ...(both ? { est: both } : {}) }); return; }
    const minutes = both ?? (task.mode === 'fixed' ? task.priorMinutes : Math.round(est && est.n ? est.meanMin : task.priorMinutes));
    maybeRate(task, item, minutes, mat === 'new' || mat === 'learning' ? rates.rating : drifted(data.log, task.id) ? 1 : 0);   // he chose: no timer asks only while the chore is being learned
  };
  // Logging without a timer always carries a duration: the estimate is offered first and one tap accepts it.
  const logWithoutTimer = (task: TaskType) => {
    const est = data.estimates[task.id];
    const guess = Math.round(est && est.n ? est.meanMin : task.priorMinutes);
    if (task.mode === 'measured') { setFlow({ step: 'minutes', task, item: null, est: guess }); return; }
    finish(task, null);
  };
  const maybeRate = (task: TaskType, item: PlannedItem | null, minutes: number, p: number) => {
    if (shouldAsk(p, rand)) setFlow({ step: 'rate', task, item, minutes });
    else void commit(task, item, minutes, {});
  };
  const commit = async (task: TaskType, item: PlannedItem | null, minutes: number, r: Ratings) => {
    setFlow(null);
    const split = bundleSplit(item, minutes);
    await actions.logDone(task.id, split.main, r, { planned: item !== null, ...(split.with.length ? { with: split.with } : {}) });
    setUndo({ id: '', label: taskName(task, lang) });
  };

  const recent = recentDone(data.log, data.me, data.now);
  const unplaced = data.unplaced.filter((u) => !u.reason.startsWith('waiting'));
  const pick = flow?.step === 'reschedule' ? nexoSlot(flow.item) : null;
  const runTask = running ? byId.get(running.taskId) : undefined;
  // no chore yet, or one that is no longer in the list: Finish then asks what it was, so a timer can always be ended
  const open = isOpenTimer(running) || (running !== null && !runTask && data.tasks.length > 0);
  // What asks her or informs her: the other person's timer and the swaps waiting for an answer.
  const waiting = (
    <>
      {othersTiming.map((o) => {
        const task = o.taskId ? byId.get(o.taskId) : undefined;
        const time = o.minutes >= 60 ? `${Math.floor(o.minutes / 60)} ${t(lang, 'hourShort')} ${o.minutes % 60} ${t(lang, 'minutes')}` : `${o.minutes} ${t(lang, 'minutes')}`;
        return (
          <p className="panel kaji-other mut" key={o.uid}>
            <i className="kaji-dot" style={{ background: memberColor(data.members.findIndex((x) => x.uid === o.uid)) }} />
            <span>{nameOf(o.uid)} {task ? `${t(lang, o.paused ? 'otherPaused' : 'otherDoing')} ${taskName(task, lang)}` : t(lang, 'otherTiming')}, {time}{!task && o.paused ? ` (${t(lang, 'paused').toLowerCase()})` : ''}</span>
          </p>
        );
      })}
      {openSwaps.map((s) => (
        <div className="panel kaji-swap" key={s.id}>
          <span>{nameOf(s.fromUid)} {t(lang, 'swapFromName')}: {byId.get(s.taskId)?.icon} {taskName(byId.get(s.taskId), lang, s.taskId)} {clockLabel(s.start)}</span>
          <span><button className="copy-main" onClick={() => void actions.answerSwap(s, true)}>{t(lang, 'accept')}</button> <button className="chip-btn" onClick={() => void actions.answerSwap(s, false)}>{t(lang, 'decline')}</button></span>
        </div>
      ))}
    </>
  );
  const chores = (
    <>
      {swapErr ? <p className="notice" role="alert">{t(lang, 'swapFailed')}</p> : null}
      <h2 className="group-title">{t(lang, 'yourChores')}</h2>
      {mine.length === 0 ? (
        <div className="panel kaji-empty"><b>{t(lang, 'nothingToday')}</b><p className="mut">{t(lang, 'nothingTodayHelp')}</p></div>
      ) : (
        <ul className="kaji-list panel">
          {mine.map((i) => {
            const task = byId.get(i.taskId);
            if (!task) return null;
            const on = running?.itemId === i.id;
            return (
              <li key={i.id} className="kaji-item">
                <span className="kaji-ic">{task.icon}</span>
                <span className="kaji-main"><b>{taskName(task, lang)}{withNames(i)}</b>
                  <small className="mut">{clockLabel(i.start)}–{clockLabel(i.end)} · {task.mode === 'fixed' ? t(lang, 'fixedWindow') : `${Math.round((i.end - i.start) / 60000)} ${t(lang, 'minutes')}`}</small></span>
                <span className="kaji-acts">
                  {on ? (
                    <button className="copy-main" onClick={() => finish(task, i, running)}>{t(lang, 'finish')}</button>
                  ) : (
                    <button className="copy-main" disabled={running !== null} onClick={() => start(i)}>{t(lang, 'start')}</button>
                  )}
                  <button className="chip-btn small" onClick={() => setFlow({ step: 'reschedule', task, item: i })}>{t(lang, 'reschedule')}</button>
                  <button className="chip-btn small" onClick={() => setFlow({ step: 'dismiss', task, item: i })}>{t(lang, 'dismiss')}</button>
                  <button className="chip-btn kaji-more" aria-label={t(lang, 'more')} aria-expanded={menu === i.id} onClick={() => setMenu(menu === i.id ? null : i.id)}>⋯</button>
                  {menu === i.id ? (
                    <>
                      {on ? null : <button className="chip-btn" onClick={() => { setMenu(null); finish(task, i); }}>{t(lang, 'doneNoTimer')}</button>}
                      <button className="chip-btn" onClick={() => { setMenu(null); void actions.notToday(i); }}>{t(lang, 'notToday')}</button>
                      {(() => {
                        const to = swapTarget(task);
                        if (!to) return null;
                        const state = swapButtonState(latestSwap(data.swaps, data.me, i), sendingSwap === i.id);
                        return <button className="chip-btn" disabled={state !== 'idle'} onClick={() => void askSwap(i, to.uid)}>{state === 'sending' ? t(lang, 'swapSending') : state === 'open' ? `${t(lang, 'swapSent')} ${to.name}` : state === 'declined' ? `${to.name}: ${t(lang, 'swapDeclined')}` : t(lang, 'swap')}</button>;
                      })()}
                    </>
                  ) : null}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
  const food = <FoodStrip data={data} lang={lang} onNone={(id) => void actions.foodAdjust(id, 'fridge', 0, 0)} {...(onFood ? { onOpen: onFood } : {})} />;
  // Until a portion has been counted the strip has nothing to warn about, so his chores come before it.
  const foodLater = !guest && !counted(data.food ?? []);
  return (
    <>
      {open && running ? (
        <div className="panel kaji-run" role="status">
          <div><small className="mut">{running.pausedAt === undefined ? t(lang, 'running') : t(lang, 'paused')}</small><b>{t(lang, 'quickRunning')}</b></div>
          <span className="kaji-clock">{clockText(endAt(running, timer.now()) - running.start)}</span>
          <button className="copy-main" onClick={() => setFlow({ step: 'kind', run: running, end: endAt(running, timer.now()) })}>{t(lang, 'finish')}</button>
          <button className="chip-btn" onClick={timer.toggle}>{running.pausedAt === undefined ? t(lang, 'pause') : t(lang, 'resume')}</button>
          <button className="chip-btn" onClick={timer.cancel}>{t(lang, 'discard')}</button>
        </div>
      ) : null}
      {running && runTask ? (
        <div className="panel kaji-run" role="status">
          <div><small className="mut">{running.pausedAt === undefined ? t(lang, 'running') : t(lang, 'paused')}</small><b>{runTask.icon} {taskName(runTask, lang)}</b></div>
          <span className="kaji-clock">{clockText(endAt(running, timer.now()) - running.start)}</span>
          <button className="copy-main" onClick={() => finish(runTask, mine.find((i) => i.id === running.itemId) ?? null, running)}>{t(lang, 'finish')}</button>
          <button className="chip-btn" onClick={timer.toggle}>{running.pausedAt === undefined ? t(lang, 'pause') : t(lang, 'resume')}</button>
          <button className="chip-btn" onClick={timer.cancel}>{t(lang, 'stop')}</button>
        </div>
      ) : null}
      <FoodAsk data={data} actions={actions} lang={lang} />
      {/* The guest app opens on her own chores (2026-12-24): they were three screens down, under food, requests and Do it now. */}
      {guest ? <>{chores}{waiting}</> : waiting}
      {foodLater ? null : food}
      <AskButton data={data} lang={lang} actions={actions} asks={asks} />
      {guest && owner ? <DoItNow data={data} lang={lang} owner={owner.name} asks={actionAsks} pending={pendingIds} send={sendAct} undo={undoAct} {...(previewLists ? { previewLists } : {})} /> : null}
      {guest ? null : chores}
      {foodLater ? food : null}
      <h2 className="group-title">{t(lang, 'home')}</h2>
      <HomeStrip data={data} actions={actions} lang={lang} />
      {theirs.length ? (
        <>
          <h2 className="group-title">{t(lang, 'theirChores')}</h2>
          <ul className="kaji-list panel">
            {theirs.map(({ i, m }) => {
              const task = byId.get(i.taskId);
              return task ? (
                <li key={i.id} className="kaji-item kaji-dim">
                  <span className="kaji-ic">{task.icon}</span>
                  <span className="kaji-main"><b>{taskName(task, lang)}{withNames(i)}</b><small className="mut">{clockLabel(i.start)} · {m.name}</small></span>
                  <i className="kaji-dot" style={{ background: memberColor(data.members.findIndex((x) => x.uid === m.uid)) }} />
                </li>
              ) : null;
            })}
          </ul>
        </>
      ) : null}
      {recent.length ? (
        <>
          <h2 className="group-title">{t(lang, 'recentDone')}</h2>
          <ul className="kaji-list panel">
            {(allDone ? recent : recent.slice(0, RECENT_SHOWN)).map(({ event, rated }) => {
              const task = byId.get(event.taskId) ?? (event.custom ? customTask(event.custom) : undefined);
              return task ? (
                <li key={event.id} className="kaji-item">
                  <span className="kaji-ic">{task.icon}</span>
                  <span className="kaji-main"><b>{taskName(task, lang)}</b><small className="mut"><button type="button" className="chip-btn small" aria-label={`${t(lang, 'edit')} ${event.minutes} ${t(lang, 'minutes')}`} onClick={() => setFlow({ step: 'later', task, event })}>{event.minutes} {t(lang, 'minutes')} ✎</button>{event.note ? ` · ${event.note.length > 40 ? event.note.slice(0, 40) + '…' : event.note}` : ''}</small></span>
                  <span className="kaji-end">
                    <button className="chip-btn small" onClick={() => setFlow({ step: 'later', task, event })}>{rated ? t(lang, 'edit') : t(lang, 'rate')}</button>
                    {/* only the doer's own are listed here, so each can be taken back (nmy3348oq1k5, 2026-12-25) */}
                    <ConfirmButton label={t(lang, 'remove')} ariaLabel={`${t(lang, 'remove')} ${taskName(task, lang)}`} onConfirm={() => removeDone(actions, lang, event, taskName(task, lang))} />
                  </span>
                </li>
              ) : null;
            })}
            {recent.length > RECENT_SHOWN + 1 ? <li className="kaji-item"><button type="button" className="chip-btn" aria-expanded={allDone} onClick={() => setAllDone(!allDone)}>{allDone ? t(lang, 'showLess') : t(lang, 'showMore').replace('{n}', String(recent.length - RECENT_SHOWN))}</button></li> : null}
          </ul>
        </>
      ) : null}
      {/* a chore waiting for room later in the week is not a problem to report (adaptive schedule, 2026-12-20) */}
      {unplaced.length ? <p className="notice">{t(lang, 'unplaced')}: {[...new Set(unplaced.map((u) => { const x = byId.get(u.taskId); return `${x ? `${x.icon} ` : ''}${taskName(x, lang, u.taskId)}`; }))].slice(0, 4).join(', ')}</p> : null}
      {running ? null : <button className="kaji-fab" aria-label={t(lang, 'startTimer')} onClick={startOpen}>+</button>}
      {running ? null : <p className="kaji-nolog"><button className="chip-btn small" onClick={() => setFlow({ step: 'log' })}>{t(lang, 'logNoTimer')}</button></p>}
      {undo ? <div className="kaji-toast" role="status">{t(lang, 'saved')}: {undo.label}</div> : null}
      {flow?.step === 'log' ? <LogSheet lang={lang} tasks={data.tasks} onCancel={() => setFlow(null)} onPick={(task) => { setFlow(null); logWithoutTimer(task); }} /> : null}
      {/* gone by itself when the timer is finished or discarded on another device meanwhile */}
      {flow?.step === 'kind' && running?.run === flow.run.run ? <KindSheet lang={lang} tasks={data.tasks} minutes={elapsedMin(flow.run.start, flow.end)} now={flow.end} onCancel={() => setFlow(null)} onPick={(k) => kindPicked(k, flow.run, flow.end)} /> : null}
      {flow?.step === 'minutes' ? (
        <HowLongSheet lang={lang} task={flow.task} choices={recentAnswers(data.log, flow.task.id, flow.est ?? flow.task.priorMinutes)} onCancel={() => setFlow(null)}
          onPick={(m) => { const est = data.estimates[flow.task.id]; const mat = est ? maturity(est, flow.task, data.log, data.now) : 'new'; maybeRate(flow.task, flow.item, m, (mat === 'new' || mat === 'learning' || drifted(data.log, flow.task.id)) ? 1 : 0); }} />
      ) : null}
      {flow?.step === 'forgot' && running?.run === flow.run.run ? (
        <HowLongSheet lang={lang} task={flow.task} choices={flow.choices} about={t(lang, 'forgotAbout').replace('{t}', spanText(flow.ran))} onCancel={() => setFlow(null)}
          onPick={(m) => finishTimed(flow.run, flow.end, flow.task, flow.item, flow.custom, flow.isNew, m)} />
      ) : null}
      {flow?.step === 'later' ? (
        <RateSheet lang={lang} task={flow.task} later minutes={flow.minutes ?? flow.event.minutes} onMinutes={(m) => setFlow({ ...flow, minutes: Math.max(1, m) })} initial={{ ...(flow.event.effort ? { effort: flow.event.effort } : {}), ...(flow.event.dislike ? { dislike: flow.event.dislike } : {}), ...(flow.event.enjoyment ? { enjoyment: flow.event.enjoyment } : {}), ...(flow.event.note ? { note: flow.event.note } : {}) }}
          also={alsoOf(flow.task, flow.event.at)} onSkip={() => setFlow(null)} onSave={(r, also) => { logAlso(also, flow.event.at); void actions.rate(flow.event.id, flow.minutes !== undefined && flow.minutes !== flow.event.minutes ? { ...r, minutes: flow.minutes } : r); setFlow(null); }} />
      ) : null}
      {flow?.step === 'reschedule' ? (
        <RescheduleSheet lang={lang} task={flow.task} item={flow.item} now={Date.now() > data.now ? Date.now() : data.now} settings={data.settings} nexo={pick} nexoWho={pick && pick.uid !== flow.item.uid ? nameOf(pick.uid) : ''} onCancel={() => setFlow(null)}
          onPick={(start, reason, note, toUid) => { void actions.reschedule(flow.item, start, reason, note, toUid); setFlow(null); setUndo({ id: '', label: `${taskName(flow.task, lang)} · ${t(lang, 'movedTo')} ${clockLabel(start)}` }); }} />
      ) : null}
      {flow?.step === 'dismiss' ? (
        <DismissSheet lang={lang} task={flow.task} onCancel={() => setFlow(null)}
          onConfirm={(reason, note) => { void actions.dismiss(flow.item, reason, note); setFlow(null); setUndo({ id: '', label: `${taskName(flow.task, lang)} · ${t(lang, 'dismissed')}` }); }} />
      ) : null}
      {flow?.step === 'timed' ? (
        <RateSheet lang={lang} task={flow.task} minutes={flow.minutes} onMinutes={(m) => setFlow({ ...flow, minutes: capMinutes(m) })} onSkip={() => amend(flow, {})} also={alsoOf(flow.task)} onSave={(r, also) => { amend(flow, r); logAlso(also); }} />
      ) : null}
      {flow?.step === 'rate' ? (
        <RateSheet lang={lang} task={flow.task} minutes={flow.minutes} onMinutes={(m) => setFlow({ ...flow, minutes: Math.max(1, m) })} onSkip={() => void commit(flow.task, flow.item, flow.minutes, {})} also={alsoOf(flow.task)} onSave={(r, also) => { void commit(flow.task, flow.item, flow.minutes, r); logAlso(also); }} />
      ) : null}
    </>
  );
}
