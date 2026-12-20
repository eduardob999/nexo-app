import { t } from './i18n';
import type { Lang } from './model';
import { choreStats, DAY_PARTS, summary, weekly } from './stats';
import type { KajiData } from './ui';
import { memberColor, taskName } from './view';

const DOW = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

/** One row of cells, darker where the chore is done more often. Single hue, magnitude only; every cell has its count in the tooltip. */
function Strip({ counts, labels, title }: { counts: number[]; labels: readonly string[]; title: string }) {
  const max = Math.max(1, ...counts);
  return (
    <span className="kaji-strip" role="img" aria-label={`${title}: ${counts.map((c, i) => `${labels[i]} ${c}`).join(', ')}`}>
      {counts.map((c, i) => (
        <span key={i} className="kaji-cell" title={`${labels[i]}: ${c}`} style={{ background: c ? `color-mix(in srgb, var(--accent) ${Math.round(20 + 80 * (c / max))}%, transparent)` : 'var(--line)' }}>
          <small>{labels[i]?.slice(0, 1)}</small>
        </span>
      ))}
    </span>
  );
}

const days = (d: number | null) => (d === null ? '–' : d < 1.5 ? `${Math.round(d * 24)} h` : `${d.toFixed(d < 10 ? 1 : 0)} d`);

/**
 * The Statistics tab (his words, 2026-12-20, nmxvvsfzn2d8): what is done, how often, by whom, on which days and at what time, and
 * whether it is going up or down. Everything comes from the log.
 */
export function StatsScreen({ data, lang }: { data: KajiData; lang: Lang }) {
  const sum = summary(data.log, data.members, data.now);
  const weeks = weekly(data.log, data.members, data.now);
  const all = choreStats(data.tasks, data.log, data.now);
  const rows = all.filter((r) => r.nAll > 0);
  // chores never logged are one line, not a card each: they are the candidates to drop or to rethink
  const never = all.filter((r) => r.nAll === 0);
  const maxWeek = Math.max(1, ...weeks.map((w) => w.total));
  const name = (uid: string) => data.members.find((m) => m.uid === uid)?.name ?? '?';
  return (
    <>
      <div className="panel kaji-bal">
        <span className="kicker">{t(lang, 'window28').toUpperCase()}</span>
        <div className="kaji-stat-tiles">
          <div><b className="kaji-pct">{sum.done28}</b><small className="mut">{t(lang, 'statDone')}</small></div>
          <div><b className="kaji-pct">{sum.activeDays28}</b><small className="mut">{t(lang, 'statDays')}</small></div>
          <div><b className="kaji-pct">{sum.plannedShare === null ? '–' : `${Math.round(sum.plannedShare * 100)}%`}</b><small className="mut">{t(lang, 'statPlanned')}</small></div>
        </div>
        <div className="kaji-cols">
          {data.members.map((m, i) => (
            <div key={m.uid}><i className="kaji-dot" style={{ background: memberColor(i) }} /> <b>{m.name}</b>
              <small className="mut">{sum.byUid28[m.uid] ?? 0} {t(lang, 'statChores')} · {Math.round(sum.minutesByUid28[m.uid] ?? 0)} {t(lang, 'minutes')}</small></div>
          ))}
        </div>
      </div>

      <h2 className="group-title">{t(lang, 'statWeeks')}</h2>
      <div className="panel kaji-bal">
        <svg className="kaji-weeks" viewBox="0 0 330 120" role="img" aria-label={weeks.map((w) => `${new Date(w.from + 9 * 3600000).toISOString().slice(5, 10)}: ${w.total}`).join(', ')}>
          {weeks.map((w, k) => {
            const x = 8 + k * 40;
            let y = 100;
            return (
              <g key={w.from}>
                <title>{`${new Date(w.from + 9 * 3600000).toISOString().slice(5, 10)}: ${data.members.map((m) => `${m.name} ${w.byUid[m.uid] ?? 0}`).join(', ')}`}</title>
                <rect x={x - 4} y={0} width={40} height={120} fill="transparent" />
                {data.members.map((m, i) => {
                  const h = ((w.byUid[m.uid] ?? 0) / maxWeek) * 86;
                  if (h <= 0) return null;
                  y -= h;
                  return <rect key={m.uid} x={x} y={y + (i ? 2 : 0)} width={28} height={Math.max(0, h - (i ? 2 : 0))} rx={i === data.members.length - 1 ? 4 : 0} fill={memberColor(i)} />;
                })}
                <text x={x + 14} y={114} fontSize="10" textAnchor="middle" fill="var(--muted)">{new Date(w.from + 9 * 3600000).toISOString().slice(5, 10).replace('-', '/')}</text>
                {w.total ? <text x={x + 14} y={y - 3} fontSize="10" textAnchor="middle" fill="var(--muted)">{w.total}</text> : null}
              </g>
            );
          })}
          <line x1="4" x2="326" y1="100.5" y2="100.5" stroke="var(--edge)" />
        </svg>
        <div className="kaji-legend">{data.members.map((m, i) => <span key={m.uid}><i className="kaji-dot" style={{ background: memberColor(i) }} /> {m.name}</span>)}</div>
      </div>

      <h2 className="group-title">{t(lang, 'statChoresTitle')}</h2>
      <p className="mut kaji-line kaji-stat-about">{t(lang, 'statAbout')}</p>
      <ul className="kaji-stats">
        {rows.map((r) => {
          const up = r.trend.recent - r.trend.before;
          return (
            <li key={r.task.id} className="panel">
              <div className="kaji-stat-head"><span>{r.task.icon} {taskName(r.task, lang)}{r.legacy ? <small className="mut"> · {t(lang, 'legacyChore')}</small> : null}</span>
                <b title={t(lang, 'statTrend')}>{r.n28}{up > 0 ? ' ↑' : up < 0 ? ' ↓' : ''}</b></div>
              <small className="mut">
                {t(lang, 'statEvery')} {days(r.gapDays)}
                {r.planEvery !== null ? ` · ${t(lang, 'statPlannedEvery')} ${days(r.planEvery)}` : ''}
                {r.catalogEvery !== null && r.planEvery !== null && Math.abs(r.catalogEvery - r.planEvery) > 0.5 ? ` (${t(lang, 'statWas')} ${days(r.catalogEvery)})` : ''}
                {r.meanMin !== null ? ` · ${Math.round(r.meanMin)} ${t(lang, 'minutes')}` : ''}
                {r.skipped28 ? ` · ${r.skipped28} ${t(lang, 'statSkipped')}` : ''}
              </small>
              <small className="mut">{r.nAll ? data.members.map((m) => `${name(m.uid)} ${r.byUid[m.uid] ?? 0}`).join(' · ') : t(lang, 'statNever')}{r.nAll ? ` · ${t(lang, 'statTotal')} ${r.nAll}` : ''}</small>
              {r.nAll ? <div className="kaji-stat-strips"><Strip counts={r.byDow} labels={DOW} title={t(lang, 'statWeekday')} /><Strip counts={r.byPart} labels={DAY_PARTS.map((p) => p.label)} title={t(lang, 'statTime')} /></div> : null}
            </li>
          );
        })}
      </ul>
      {never.length ? <div className="panel kaji-bal"><b>{t(lang, 'statNever')}</b><small className="mut">{never.map((r) => `${r.task.icon} ${taskName(r.task, lang)}`).join(' · ')}</small></div> : null}
    </>
  );
}
