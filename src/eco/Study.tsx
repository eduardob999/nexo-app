import { useEffect } from 'react';
import { auth } from '../firebase';
import { cachedRole } from '../role';
import { loadSettings } from '../settings';
import type { Card } from '../types';
import { ECO_APPS, ECO_JLPT, ECO_STALE_MS, planFor, tokyoDay, type EcoAppPlan, type EcoStudyApp } from './contract';
import {
  bufferLine, buildStudyPlan, hhmm, mayWritePlan, progress, STUDY_CHOICES, timedToday,
  type NexoStudyPlan, type StudySummaries,
} from './plan';
import { asOfLabel, courseToday, useEco, writePlan } from './useEco';
import './hub.css';

/** Where Start goes for each app, with ?from=nexo so the app shows its Back to Nexo chip (CONTRACT 3.3, 10.2). */
export const STUDY_START: Record<EcoStudyApp, string> = {
  kanjiba: `${ECO_APPS.kanjiba.base}?from=nexo#/study.practice`,
  jlpt: `${ECO_JLPT.base}?from=nexo#/today`,
};

/** When this device last wrote a plan, per uid. Together with the stored updatedAt it keeps writes ten minutes apart. */
const lastWrite = new Map<string, number>();

export interface StudyRow {
  app: EcoStudyApp;
  name: string;
  done: number;
  target: number;
  met: boolean;
  /** The plan gives it minutes today. Always true in the block on Today, which leaves the others out. */
  planned: boolean;
  /** Lines under the name, plain facts only. */
  lines: string[];
  stale: boolean;
  asOf: string;
  synced: boolean;
  href: string;
}

/** What the block shows, from the summaries, the plan and the clock. Pure. `page`: the Study page, which lists both apps every day and has the buffer in its own place. */
export function studyView(summaries: StudySummaries, plan: NexoStudyPlan, now: number, page = false): {
  rows: StudyRow[]; minutes: number; slot: string; allDone: boolean; rest: boolean;
} {
  const rows: StudyRow[] = (['kanjiba', 'jlpt'] as const).map((app) => {
    const s = summaries[app];
    const p: EcoAppPlan | null = planFor(plan, app, now);
    const { done, target } = progress(s, p, now);
    const stale = !!s && now - s.updatedAt > ECO_STALE_MS;
    const lines: string[] = [];
    if (s && stale) lines.push(`as of ${asOfLabel(s.updatedAt)}`);
    if (app === 'kanjiba' && !page) { const b = bufferLine(s); if (b) lines.push(b); }
    // The headline counts "today", so one written on an earlier day is left out.
    if (app === 'jlpt' && s?.headline && tokyoDay(s.updatedAt) === tokyoDay(now)) lines.push(s.headline.slice(0, 80));
    // Never synced means the app was never opened signed in on any device: say the one step that fixes it.
    if (!s) lines.push(page ? 'No numbers from it yet' : app === 'jlpt' ? 'Open it once and sign in' : 'Not synced yet');
    const planned = (p?.minutes ?? 0) > 0;
    if (p?.note && (planned || page)) lines.push(p.note);
    return {
      app, name: app === 'jlpt' ? ECO_JLPT.name : ECO_APPS[app].name, done, target, met: target > 0 && done >= target, planned,
      lines, stale, asOf: s ? asOfLabel(s.updatedAt) : '', synced: !!s, href: STUDY_START[app],
    };
  }).filter((r) => page || r.planned);
  const slots = Object.values(plan.apps).map((a) => a?.slot).filter((x): x is { start: number; end: number } => !!x);
  const slot = slots.length ? `${hhmm(Math.min(...slots.map((x) => x.start)))} to ${hhmm(Math.max(...slots.map((x) => x.end)))}` : '';
  const rest = plan.minutes === 0;
  return { rows, minutes: plan.minutes, slot, rest, allDone: !rest && rows.some((r) => r.planned) && rows.every((r) => r.met || !r.planned) };
}

/** The day's kanji are answered inside Nexo; past the target, the app itself. */
const goHref = (r: StudyRow) => (r.app === 'kanjiba' && !r.met ? '#/practice' : r.href);
const goLabel = (r: StudyRow) => (r.met ? 'More' : r.planned ? 'Start' : 'Open');
const Chevron = () => <svg className="study-chev" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg>;

const Tick = () => <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m4 12.5 5 5L20 6.5" /></svg>;
const Play = () => <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 3.5v17l14-8.5z" /></svg>;

function choiceLabel(m: number): string { return m === 0 ? 'Rest' : `${m}`; }

/**
 * Study (CONTRACT 10.5): Nexo decides the minutes and the split, each app the items. On Today it is one row, the minutes
 * and one button per app that opens it, with its progress on it; the rest is a tap away on the Study page, which shows the
 * same block with `page` set. It also keeps `eco/plan` current, owner only.
 */
export function StudyBlock({ cards, page = false }: { cards: Card[]; page?: boolean }) {
  const { docs, plan: stored, loaded, now, uid, goal } = useEco(auth.currentUser?.uid);
  const settings = loadSettings();
  const today = tokyoDay(now);
  const chosen = stored && stored.day === today ? stored.chosen ?? null : null;
  const busy = timedToday(cards, now);
  const next = buildStudyPlan(docs, busy, { minutesPerDay: settings.study, today: chosen, goal }, now, stored);
  const canWrite = !!uid && cachedRole(uid) !== 'guest';

  useEffect(() => {
    if (!uid || !loaded || !canWrite) return;
    if (!mayWritePlan(stored, next, lastWrite.get(uid) ?? 0, now)) return;
    lastWrite.set(uid, now);
    void writePlan(uid, next).catch(() => { /* offline: the cached write reaches Firestore later */ });
  });

  if (!uid) return null;
  const pick = (m: number) => {
    if (!canWrite) return;
    const t = Date.now();
    const p = buildStudyPlan(docs, timedToday(cards, t), { minutesPerDay: settings.study, today: m, goal }, t, stored);
    lastWrite.set(uid, t);
    void writePlan(uid, p).catch(() => {});
  };
  const shown = stored && stored.day === today ? stored : next;
  const v = studyView(docs, shown, now, page);
  const course = v.rest && !page ? null : courseToday(docs.course, now);
  const current = chosen ?? (shown.chosen ?? null);

  if (v.allDone && !page && (!course || course.met)) {
    return <a className="study-done" href="#/study"><b>Study done</b><span className="num"> · {v.minutes} min</span><Chevron /></a>;
  }
  const amount = v.rest ? 'Rest day' : `${v.minutes} min`;
  if (!page) {
    return (
      <section className="study-line" aria-label="Study">
        <a className="study-open" href="#/study"><b>Study<Chevron /></b><small className="num">{amount}</small></a>
        {v.rows.map((r) => (
          <a key={r.app} className="study-pill num" data-app={r.app} data-met={r.met ? '' : undefined} data-stale={r.stale ? '' : undefined} href={goHref(r)}
            aria-label={`${goLabel(r)} ${r.name}${r.target > 0 ? `, ${r.done} of ${r.target} done` : ''}${r.stale ? `, as of ${r.asOf}` : ''}`}>
            {r.met
              ? <Tick />
              : <Play />}
            <span>{r.name}</span>{r.target > 0 ? <span className="study-n">{r.done}/{r.target}</span> : null}
          </a>
        ))}
        {course ? (
          <a className="study-pill num" data-app="course" data-met={course.met ? '' : undefined} href="#/course" aria-label={`Course, ${course.met ? 'done today' : course.line}`}>
            {course.met ? <Tick /> : <Play />}<span>Course</span>{course.due && !course.met ? <span className="study-n">{course.due}</span> : null}
          </a>
        ) : null}
      </section>
    );
  }
  return (
    <section className="study" aria-label="Study">
      <div className="study-head">
        <h2 className="study-title"><span className="kicker">Plan</span><span className="study-sub num">{v.rest ? 'Rest day' : `${v.minutes} min today${v.slot ? ` · ${v.slot}` : ''}`}</span></h2>
        <div className="seg study-seg" role="group" aria-label="Study minutes today">
          {STUDY_CHOICES.map((m) => (
            <button key={m} aria-pressed={current === m || (current == null && m === v.minutes)} onClick={() => pick(m)}>{choiceLabel(m)}</button>
          ))}
        </div>
      </div>
      {v.rows.length || course ? (
        <ul className="study-rows">
          {v.rows.map((r) => (
            <li key={r.app} className="study-row" data-app={r.app} data-stale={r.stale ? '' : undefined} data-met={r.met || !r.planned ? '' : undefined}>
              <span className="study-text">
                <span className="study-name">{r.name}</span>
                {r.lines.map((l) => (
                  <small key={l} className="num">{l.split(' · ').map((part, i) => <span key={i}>{i ? ' · ' : ''}<span className="study-nb">{part}</span></span>)}</small>
                ))}
              </span>
              <span className="study-side">
                {r.target > 0 ? <span className="study-count num" aria-label={`${r.done} of ${r.target} done`}><b>{r.done}</b>/{r.target}</span> : null}
                <a className="study-go" href={goHref(r)} aria-label={`${goLabel(r)} ${r.name}`}>{goLabel(r)}</a>
              </span>
            </li>
          ))}
          {course ? (
            <li className="study-row" data-app="course" data-met={course.met ? '' : undefined}>
              <span className="study-text"><span className="study-name">Course</span><small className="num">{course.line}</small></span>
              <span className="study-side"><a className="study-go" href="#/course" aria-label={`${course.met ? 'More' : 'Start'} Course`}>{course.met ? 'More' : 'Start'}</a></span>
            </li>
          ) : null}
        </ul>
      ) : null}
    </section>
  );
}
