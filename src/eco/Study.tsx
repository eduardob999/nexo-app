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
import { asOfLabel, useEco, writePlan } from './useEco';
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
  /** Lines under the name, plain facts only. */
  lines: string[];
  stale: boolean;
  asOf: string;
  synced: boolean;
  href: string;
}

/** What the block shows, from the summaries, the plan and the clock. Pure. */
export function studyView(summaries: StudySummaries, plan: NexoStudyPlan, now: number): {
  rows: StudyRow[]; minutes: number; slot: string; allDone: boolean; rest: boolean;
} {
  const rows: StudyRow[] = (['kanjiba', 'jlpt'] as const).map((app) => {
    const s = summaries[app];
    const p: EcoAppPlan | null = planFor(plan, app, now);
    const { done, target } = progress(s, p, now);
    const stale = !!s && now - s.updatedAt > ECO_STALE_MS;
    const lines: string[] = [];
    if (s && stale) lines.push(`as of ${asOfLabel(s.updatedAt)}`);
    if (app === 'kanjiba') { const b = bufferLine(s); if (b) lines.push(b); }
    if (app === 'jlpt' && s?.headline) lines.push(s.headline.slice(0, 80));
    // Never synced means the app was never opened signed in on any device: say the one step that fixes it.
    if (!s) lines.push(app === 'jlpt' ? 'Open it once and sign in' : 'Not synced yet');
    if (p && p.minutes > 0) lines.push(p.note);
    return {
      app, name: app === 'jlpt' ? ECO_JLPT.name : ECO_APPS[app].name, done, target, met: target > 0 && done >= target,
      lines, stale, asOf: s ? asOfLabel(s.updatedAt) : '', synced: !!s, href: STUDY_START[app],
    };
  }).filter((r) => (planFor(plan, r.app, now)?.minutes ?? 0) > 0);
  const slots = Object.values(plan.apps).map((a) => a?.slot).filter((x): x is { start: number; end: number } => !!x);
  const slot = slots.length ? `${hhmm(Math.min(...slots.map((x) => x.start)))} to ${hhmm(Math.max(...slots.map((x) => x.end)))}` : '';
  const rest = plan.minutes === 0;
  return { rows, minutes: plan.minutes, slot, rest, allDone: !rest && rows.length > 0 && rows.every((r) => r.met) };
}

function choiceLabel(m: number): string { return m === 0 ? 'Rest' : `${m}`; }

/**
 * The Study block on Today (CONTRACT 10.5): Nexo decides the minutes and the split, each app the items. One row per app
 * with today's progress and a Start link; one line once both targets are met. It also keeps `eco/plan` current, owner only.
 */
export function StudyBlock({ cards }: { cards: Card[] }) {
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
  const v = studyView(docs, shown, now);
  const current = chosen ?? (shown.chosen ?? null);

  if (v.allDone) {
    return <p className="study-done" role="status"><b>Study done</b><span className="num"> · {v.minutes} min</span></p>;
  }
  return (
    <section className="study" aria-label="Study">
      <div className="study-head">
        <span className="study-title">
          <span className="kicker">Study</span>
          <span className="study-sub num">{v.rest ? 'Rest day' : `${v.minutes} min today${v.slot ? ` · ${v.slot}` : ''}`}</span>
        </span>
        <div className="seg study-seg" role="group" aria-label="Study minutes today">
          {STUDY_CHOICES.map((m) => (
            <button key={m} aria-pressed={current === m || (current == null && m === v.minutes)} onClick={() => pick(m)}>{choiceLabel(m)}</button>
          ))}
        </div>
      </div>
      {v.rows.length ? (
        <ul className="study-rows">
          {v.rows.map((r) => (
            <li key={r.app} className="study-row" data-app={r.app} data-stale={r.stale ? '' : undefined} data-met={r.met ? '' : undefined}>
              <span className="study-text">
                <span className="study-name">{r.name}</span>
                {r.lines.map((l) => (
                  <small key={l} className="num">{l.split(' · ').map((part, i) => <span key={i}>{i ? ' · ' : ''}<span className="study-nb">{part}</span></span>)}</small>
                ))}
              </span>
              <span className="study-side">
                {r.target > 0 ? <span className="study-count num" aria-label={`${r.done} of ${r.target} done`}><b>{r.done}</b>/{r.target}</span> : null}
                <a className="study-go" href={r.href}>{r.met ? 'More' : 'Start'}</a>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
