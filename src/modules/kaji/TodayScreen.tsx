import { useEffect, useState } from 'react';
import { askRates, maturity, drifted, shouldAsk } from './adapt';
import { t } from './i18n';
import type { Lang, LogEvent, PlannedItem, TaskType } from './model';
import { AskButton } from './AskSheet';
import { DoItNow } from './ActionSheet';
import { isActionAsk, previewActions, type ActionAsk } from './actions';
import type { StoredAsk } from './asks';
import { requestUndo, sendAction, watchAsks, type KList } from './store';
import { HowLongSheet, KindSheet, LogSheet, RateSheet } from './Sheets';
import { customTask, eventFromTimer, isOpenTimer, startOpenTimer, type Kind } from './quicklog';
import { DismissSheet, RescheduleSheet } from './MoveSheets';
import { FoodStrip } from './FoodStrip';
import { HomeStrip } from './HomeStrip';
import { clockText, elapsedMin, endAt, loadTimer, pauseTimer, recentAnswers, resumeTimer, saveTimer, type Running } from './timer';
import { bundleSplit, nexoPick, swapItem } from './planner';
import { clockLabel } from './time';
import type { KajiActions, KajiData, Ratings } from './ui';
import { latestSwap, memberColor, recentDone, swapButtonState, taskName, todayFor, withNames as withLabel } from './view';

type Flow = { step: 'minutes'; task: TaskType; item: PlannedItem | null; start?: number; est?: number } | { step: 'rate'; task: TaskType; item: PlannedItem | null; minutes: number; start?: number } | { step: 'log' } | { step: 'kind'; start: number; end: number } | { step: 'later'; task: TaskType; event: LogEvent; minutes?: number } | { step: 'reschedule'; task: TaskType; item: PlannedItem } | { step: 'dismiss'; task: TaskType; item: PlannedItem } | null;

/** `askPreview` marks the preview harness: asks are invented and nothing is written. `actionPreview` picks which invented guest actions
 * show ('off' is tonight's truth: the backend switch is off). */
export function TodayScreen({ data, actions, lang, rand = Math.random, askPreview, actionPreview = 'off', previewLists, onFood }: { data: KajiData; actions: KajiActions; lang: Lang; rand?: () => number; askPreview?: StoredAsk[]; actionPreview?: 'off' | 'on'; previewLists?: KList[]; onFood?: () => void }) {
  const [running, setRunning] = useState<Running | null>(() => loadTimer());
  const [tick, setTick] = useState(() => Date.now());
  const [flow, setFlow] = useState<Flow>(null);
  const [undo, setUndo] = useState<{ id: string; label: string } | null>(null);
  const [sendingSwap, setSendingSwap] = useState<string | null>(null);
  const [swapErr, setSwapErr] = useState(false);
  const [menu, setMenu] = useState<string | null>(null);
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
    await requestUndo(data.hid, id);
  };
  useEffect(() => {
    if (!running) return undefined;
    const i = window.setInterval(() => setTick(Date.now()), 1000);
    return () => window.clearInterval(i);
  }, [running]);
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

  const start = (item: PlannedItem) => { const r = { taskId: item.taskId, itemId: item.id, start: Date.now() }; saveTimer(r); setRunning(r); };
  const startOpen = () => { const r = startOpenTimer(Date.now()); saveTimer(r); setRunning(r); };
  const kindPicked = async (k: Kind, r: Running, end: number) => {
    setFlow(null);
    const ev = eventFromTimer(r, end, data.me, k);
    if (k.kind === 'custom') { stop(); await actions.logDone(ev.taskId, ev.minutes, {}, { planned: false, start: r.start, custom: ev.custom ?? k.name }); setUndo({ id: '', label: `${k.name} · ${ev.minutes} ${t(lang, 'minutes')}` }); return; }
    const task = k.kind === 'new' ? k.task : byId.get(k.taskId);
    if (!task) return;
    if (k.kind === 'new') await actions.saveTask(task);
    stop();
    maybeRate(task, null, ev.minutes, 1, r.start);
  };
  const stop = () => { saveTimer(null); setRunning(null); };
  const togglePause = () => { if (!running) return; const r = running.pausedAt === undefined ? pauseTimer(running, Date.now()) : resumeTimer(running, Date.now()); saveTimer(r); setRunning(r); };

  const finish = (task: TaskType, item: PlannedItem | null, startedAt?: number) => {
    const est = data.estimates[task.id];
    const mat = est ? maturity(est, task, data.log, data.now) : 'new';
    const rates = askRates(mat, drifted(data.log, task.id), task, data.settings);
    const timed = startedAt !== undefined && running?.taskId === task.id;
    if (timed) { stop(); maybeRate(task, item, elapsedMin(startedAt as number, endAt(running, Date.now())), 1, startedAt); return; }       // he asked: finishing a timed chore always opens the form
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
  const maybeRate = (task: TaskType, item: PlannedItem | null, minutes: number, p: number, startedAt?: number) => {
    if (shouldAsk(p, rand)) setFlow({ step: 'rate', task, item, minutes, ...(startedAt !== undefined ? { start: startedAt } : {}) });
    else void commit(task, item, minutes, {}, startedAt);
  };
  const commit = async (task: TaskType, item: PlannedItem | null, minutes: number, r: Ratings, startedAt?: number) => {
    setFlow(null);
    const split = bundleSplit(item, minutes);
    await actions.logDone(task.id, split.main, r, { planned: item !== null, ...(startedAt !== undefined ? { start: startedAt } : {}), ...(split.with.length ? { with: split.with } : {}) });
    setUndo({ id: '', label: taskName(task, lang) });
  };

  const pick = flow?.step === 'reschedule' ? nexoSlot(flow.item) : null;
  const runTask = running ? byId.get(running.taskId) : undefined;
  const open = isOpenTimer(running);
  return (
    <>
      {open && running ? (
        <div className="panel kaji-run" role="status">
          <div><small className="mut">{running.pausedAt === undefined ? t(lang, 'running') : t(lang, 'paused')}</small><b>{t(lang, 'quickRunning')}</b></div>
          <span className="kaji-clock">{clockText(endAt(running, tick) - running.start)}</span>
          <button className="copy-main" onClick={() => setFlow({ step: 'kind', start: running.start, end: endAt(running, Date.now()) })}>{t(lang, 'finish')}</button>
          <button className="chip-btn" onClick={togglePause}>{running.pausedAt === undefined ? t(lang, 'pause') : t(lang, 'resume')}</button>
          <button className="chip-btn" onClick={stop}>{t(lang, 'discard')}</button>
        </div>
      ) : null}
      {running && runTask ? (
        <div className="panel kaji-run" role="status">
          <div><small className="mut">{running.pausedAt === undefined ? t(lang, 'running') : t(lang, 'paused')}</small><b>{runTask.icon} {taskName(runTask, lang)}</b></div>
          <span className="kaji-clock">{clockText(endAt(running, tick) - running.start)}</span>
          <button className="copy-main" onClick={() => finish(runTask, mine.find((i) => i.id === running.itemId) ?? null, running.start)}>{t(lang, 'finish')}</button>
          <button className="chip-btn" onClick={togglePause}>{running.pausedAt === undefined ? t(lang, 'pause') : t(lang, 'resume')}</button>
          <button className="chip-btn" onClick={stop}>{t(lang, 'stop')}</button>
        </div>
      ) : null}
      {openSwaps.map((s) => (
        <div className="panel kaji-swap" key={s.id}>
          <span>{nameOf(s.fromUid)} {t(lang, 'swapFromName')}: {byId.get(s.taskId)?.icon} {taskName(byId.get(s.taskId), lang, s.taskId)} {clockLabel(s.start)}</span>
          <span><button className="copy-main" onClick={() => void actions.answerSwap(s, true)}>{t(lang, 'accept')}</button> <button className="chip-btn" onClick={() => void actions.answerSwap(s, false)}>{t(lang, 'decline')}</button></span>
        </div>
      ))}
      {swapErr ? <p className="notice" role="alert">{t(lang, 'swapFailed')}</p> : null}
      <FoodStrip data={data} lang={lang} {...(onFood ? { onOpen: onFood } : {})} />
      <AskButton data={data} lang={lang} actions={actions} asks={asks} />
      {guest && owner ? <DoItNow data={data} lang={lang} owner={owner.name} asks={actionAsks} pending={pendingIds} send={sendAct} undo={undoAct} {...(previewLists ? { previewLists } : {})} /> : null}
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
                    <button className="copy-main" onClick={() => finish(task, i, running?.start)}>{t(lang, 'finish')}</button>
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
      {recentDone(data.log, data.me, data.now).length ? (
        <>
          <h2 className="group-title">{t(lang, 'recentDone')}</h2>
          <ul className="kaji-list panel">
            {recentDone(data.log, data.me, data.now).map(({ event, rated }) => {
              const task = byId.get(event.taskId) ?? (event.custom ? customTask(event.custom) : undefined);
              return task ? (
                <li key={event.id} className="kaji-item">
                  <span className="kaji-ic">{task.icon}</span>
                  <span className="kaji-main"><b>{taskName(task, lang)}</b><small className="mut"><button type="button" className="chip-btn small" aria-label={`${t(lang, 'edit')} ${event.minutes} ${t(lang, 'minutes')}`} onClick={() => setFlow({ step: 'later', task, event })}>{event.minutes} {t(lang, 'minutes')} ✎</button>{event.note ? ` · ${event.note.length > 40 ? event.note.slice(0, 40) + '…' : event.note}` : ''}</small></span>
                  <button className={rated ? 'chip-btn' : 'copy-main'} onClick={() => setFlow({ step: 'later', task, event })}>{rated ? t(lang, 'edit') : t(lang, 'rate')}</button>
                </li>
              ) : null;
            })}
          </ul>
        </>
      ) : null}
      {/* a chore waiting for room later in the week is not a problem to report (adaptive schedule, 2026-12-20) */}
      {data.unplaced.some((u) => !u.reason.startsWith('waiting')) ? <p className="notice">{t(lang, 'unplaced')}: {data.unplaced.filter((u) => !u.reason.startsWith('waiting')).slice(0, 4).map((u) => byId.get(u.taskId)?.icon ?? u.taskId).join(' ')}</p> : null}
      {running ? null : <button className="kaji-fab" aria-label={t(lang, 'startTimer')} onClick={startOpen}>+</button>}
      {running ? null : <p className="kaji-nolog"><button className="chip-btn small" onClick={() => setFlow({ step: 'log' })}>{t(lang, 'logNoTimer')}</button></p>}
      {undo ? <div className="kaji-toast" role="status">{t(lang, 'saved')}: {undo.label}</div> : null}
      {flow?.step === 'log' ? <LogSheet lang={lang} tasks={data.tasks} onCancel={() => setFlow(null)} onPick={(task) => { setFlow(null); logWithoutTimer(task); }} /> : null}
      {flow?.step === 'kind' && running ? <KindSheet lang={lang} tasks={data.tasks} minutes={elapsedMin(flow.start, flow.end)} now={flow.end} onCancel={() => setFlow(null)} onPick={(k) => void kindPicked(k, running, flow.end)} /> : null}
      {flow?.step === 'minutes' ? (
        <HowLongSheet lang={lang} task={flow.task} choices={recentAnswers(data.log, flow.task.id, flow.est ?? flow.task.priorMinutes)} onCancel={() => setFlow(null)}
          onPick={(m) => { const est = data.estimates[flow.task.id]; const mat = est ? maturity(est, flow.task, data.log, data.now) : 'new'; maybeRate(flow.task, flow.item, m, (mat === 'new' || mat === 'learning' || drifted(data.log, flow.task.id)) ? 1 : 0); }} />
      ) : null}
      {flow?.step === 'later' ? (
        <RateSheet lang={lang} task={flow.task} later minutes={flow.minutes ?? flow.event.minutes} onMinutes={(m) => setFlow({ ...flow, minutes: Math.max(1, m) })} initial={{ ...(flow.event.effort ? { effort: flow.event.effort } : {}), ...(flow.event.dislike ? { dislike: flow.event.dislike } : {}), ...(flow.event.enjoyment ? { enjoyment: flow.event.enjoyment } : {}), ...(flow.event.note ? { note: flow.event.note } : {}) }}
          onSkip={() => setFlow(null)} onSave={(r) => { void actions.rate(flow.event.id, flow.minutes !== undefined && flow.minutes !== flow.event.minutes ? { ...r, minutes: flow.minutes } : r); setFlow(null); }} />
      ) : null}
      {flow?.step === 'reschedule' ? (
        <RescheduleSheet lang={lang} task={flow.task} item={flow.item} now={Date.now() > data.now ? Date.now() : data.now} settings={data.settings} nexo={pick} nexoWho={pick && pick.uid !== flow.item.uid ? nameOf(pick.uid) : ''} onCancel={() => setFlow(null)}
          onPick={(start, reason, note, toUid) => { void actions.reschedule(flow.item, start, reason, note, toUid); setFlow(null); setUndo({ id: '', label: `${taskName(flow.task, lang)} · ${t(lang, 'movedTo')} ${clockLabel(start)}` }); }} />
      ) : null}
      {flow?.step === 'dismiss' ? (
        <DismissSheet lang={lang} task={flow.task} onCancel={() => setFlow(null)}
          onConfirm={(reason, note) => { void actions.dismiss(flow.item, reason, note); setFlow(null); setUndo({ id: '', label: `${taskName(flow.task, lang)} · ${t(lang, 'dismissed')}` }); }} />
      ) : null}
      {flow?.step === 'rate' ? (
        <RateSheet lang={lang} task={flow.task} minutes={flow.minutes} onMinutes={(m) => setFlow({ ...flow, minutes: Math.max(1, m), ...(flow.start !== undefined ? { start: Date.now() - Math.max(1, m) * 60_000 } : {}) })} onSkip={() => void commit(flow.task, flow.item, flow.minutes, {}, flow.start)} onSave={(r) => void commit(flow.task, flow.item, flow.minutes, r, flow.start)} />
      ) : null}
    </>
  );
}
