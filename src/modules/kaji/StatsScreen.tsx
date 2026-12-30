import { t } from './i18n';
import type { Lang } from './model';
import { type Avg, choreStats, DAY_PARTS, type Finding, findings, type Metrics, MIN_N, partMetrics, personMetrics, summary, weekly, workOf, type WorkWeekRow } from './stats';
import './stats.css';
import type { KajiData } from './ui';
import { memberColor, taskName } from './view';

const DOW = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

/** One row of cells, darker where the chore is done more often. Single hue, magnitude only; every cell has its count in the tooltip. */
function Strip({ counts, labels, title }: { counts: number[]; labels: readonly string[]; title: string }) {
  const max = Math.max(1, ...counts);
  return (
    <span className="kaji-strip" role="img" aria-label={`${title}: ${counts.map((c, i) => `${labels[i]} ${c}`).join(', ')}`}>
      {counts.map((c, i) => (
        <span key={i} className="kaji-cell" title={`${labels[i]}: ${c}`} style={{ background: c ? `color-mix(in srgb, var(--accent) ${Math.round(12 + 38 * (c / max))}%, transparent)` : 'var(--line)' }}>
          <small>{labels[i]?.slice(0, 1)}</small>
        </span>
      ))}
    </span>
  );
}

/** The words of the time-and-liking part (nmxys85cnyod). */
const EN = {
  shows: 'What the log shows', about: 'A difference appears here only with at least {n} doings on each side. It says what happened, not why.',
  none: 'No clear difference yet. Timing and rating more chores fills this in.',
  parts: 'By time of day', partsAbout: 'Averages out of 5 for ratings, with the number of doings in brackets. Each time of day has its own mix of chores.',
  min: 'Min', effort: 'Hard', dislike: 'Mind', enjoyment: 'Enjoy', when: 'When',
  timeNote: 'Chores done together or logged at a fixed length are left out of the minutes. Some lengths are estimates nobody corrected.',
  faster: '{a} takes less time: {x} min against {y} for {b}', mindsLess: '{a} minds it less: {x} of 5 against {y} for {b}', enjoysMore: '{a} enjoys it more: {x} of 5 against {y} for {b}',
  late: 'After 22:00, same chore and same person', against: 'against', rest: 'the rest of the day',
  dayparts: ['Night', 'Morning', 'Midday', 'Afternoon', 'Evening', 'Late'],
};
const L: Record<Lang, typeof EN> = {
  en: EN,
  es: {
    shows: 'Lo que muestra el registro', about: 'Una diferencia aparece aquí solo con al menos {n} veces de cada lado. Dice qué pasó, no por qué.',
    none: 'Todavía no hay una diferencia clara. Se llena al medir y calificar más tareas.',
    parts: 'Por hora del día', partsAbout: 'Promedios sobre 5 en las calificaciones, con el número de veces entre paréntesis. Cada hora tiene su propia mezcla de tareas.',
    min: 'Min', effort: 'Difícil', dislike: 'Molesta', enjoyment: 'Gusta', when: 'Cuándo',
    timeNote: 'Las tareas hechas juntos o registradas con duración fija no cuentan en los minutos. Algunas duraciones son estimados sin corregir.',
    faster: '{a} tarda menos: {x} min contra {y} de {b}', mindsLess: 'A {a} le molesta menos: {x} de 5 contra {y} de {b}', enjoysMore: 'A {a} le gusta más: {x} de 5 contra {y} de {b}',
    late: 'Después de las 22:00, misma tarea y misma persona', against: 'contra', rest: 'el resto del día',
    dayparts: ['Madrugada', 'Mañana', 'Mediodía', 'Tarde', 'Noche', 'Muy tarde'],
  },
  ja: {
    shows: '記録からわかること', about: 'それぞれ{n}回以上ある場合だけ差を表示します。事実だけで、理由は示しません。',
    none: 'まだはっきりした差はありません。時間と評価の記録が増えると表示されます。',
    parts: '時間帯別', partsAbout: '評価は5点満点の平均、かっこ内は回数です。時間帯ごとに家事の種類が違います。',
    min: '分', effort: '大変さ', dislike: '嫌さ', enjoyment: '楽しさ', when: '時間帯',
    timeNote: '一緒にした家事と固定時間の家事は分数に含みません。修正されていない推定時間も含まれます。',
    faster: '{a}のほうが短い: {x}分、{b}は{y}分', mindsLess: '{a}のほうが嫌ではない: 5点中{x}、{b}は{y}', enjoysMore: '{a}のほうが楽しい: 5点中{x}、{b}は{y}',
    late: '22時以降（同じ家事、同じ人）', against: '対', rest: 'その他の時間',
    dayparts: ['深夜', '朝', '昼', '午後', '夜', '夜遅く'],
  },
};
const KEYS = ['minutes', 'effort', 'dislike', 'enjoyment'] as const;
const fmt = (key: (typeof KEYS)[number], v: number) => (key === 'minutes' ? String(Math.round(v)) : v.toFixed(1));

function Cell({ k, a }: { k: (typeof KEYS)[number]; a: Avg }) {
  return <td>{a.mean === null ? <span className="mut">–</span> : <>{fmt(k, a.mean)} <small className="mut">({a.n})</small></>}</td>;
}

function MetricTable({ lang, first, rows }: { lang: Lang; first: string; rows: { label: string; color?: string; m: Metrics }[] }) {
  const w = L[lang];
  // a chore nobody timed or rated has nothing to show
  if (!rows.some((r) => KEYS.some((k) => r.m[k].n > 0))) return null;
  return (
    <table className="kaji-metrics">
      <thead><tr><th scope="col">{first}</th><th scope="col">{w.min}</th><th scope="col">{w.effort}</th><th scope="col">{w.dislike}</th><th scope="col">{w.enjoyment}</th></tr></thead>
      <tbody>{rows.map((r) => (
        <tr key={r.label}><th scope="row">{r.color ? <i className="kaji-dot" style={{ background: r.color }} /> : null} {r.label}</th>{KEYS.map((k) => <Cell key={k} k={k} a={r.m[k]} />)}</tr>
      ))}</tbody>
    </table>
  );
}

function findingText(f: Finding, lang: Lang, name: (uid: string) => string): string {
  const w = L[lang];
  if (f.kind === 'late') {
    const label = f.metric === 'minutes' ? w.min : w[f.metric];
    return `${w.late}. ${label} ${fmt(f.metric, f.late)} (n=${f.nLate}) ${w.against} ${fmt(f.metric, f.rest)} (n=${f.nRest}), ${w.rest}.`;
  }
  const k = f.kind === 'faster' ? 'minutes' : 'effort';
  const put: Record<string, string> = { a: name(f.uid), b: name(f.other), x: fmt(k, f.value), y: fmt(k, f.otherValue) };
  return `${w[f.kind].replace(/\{([abxy])\}/g, (_, c: string) => put[c] ?? '')} (n=${f.n}, ${f.otherN})`;
}

/** One stacked bar per week, a colour per person: chores, minutes or tama. */
function WeekChart({ weeks, of, unit, members }: { weeks: WorkWeekRow[]; of: 'byUid' | 'minByUid' | 'tamaByUid'; unit: string; members: KajiData['members'] }) {
  const date = (ms: number) => { const d = new Date(ms + 9 * 3600000); return `${d.getUTCDate()}/${d.getUTCMonth() + 1}`; };
  const totals = weeks.map((w) => members.reduce((a, m) => a + (w[of][m.uid] ?? 0), 0));
  const max = Math.max(1, ...totals);
  return (
    <svg className="kaji-weeks" viewBox="0 0 330 120" role="img" aria-label={`${unit}. ${weeks.map((w, k) => `${date(w.from)}: ${Math.round(totals[k] ?? 0)}`).join(', ')}`}>
      {weeks.map((w, k) => {
        const x = 8 + k * 40;
        const total = totals[k] ?? 0;
        let y = 100;
        return (
          <g key={w.from}>
            <title>{`${date(w.from)}: ${members.map((m) => `${m.name} ${Math.round(w[of][m.uid] ?? 0)} ${unit}`).join(', ')}`}</title>
            <rect x={x - 4} y={0} width={40} height={120} fill="transparent" />
            {members.map((m, i) => {
              const h = ((w[of][m.uid] ?? 0) / max) * 86;
              if (h <= 0) return null;
              y -= h;
              return <rect key={m.uid} x={x} y={y + (i ? 2 : 0)} width={28} height={Math.max(0, h - (i ? 2 : 0))} rx={i === members.length - 1 ? 4 : 0} fill={memberColor(i)} />;
            })}
            <text x={x + 14} y={114} fontSize="10" textAnchor="middle" fill="var(--muted)">{date(w.from).replace('-', '/')}</text>
            {total ? <text x={x + 14} y={y - 3} fontSize="10" textAnchor="middle" fill="var(--muted)">{Math.round(total)}</text> : null}
          </g>
        );
      })}
      <line x1="4" x2="326" y1="100.5" y2="100.5" stroke="var(--edge)" />
    </svg>
  );
}

const days = (d: number | null) => (d === null ? '–' : d < 1.5 ? `${Math.round(d * 24)} h` : `${d.toFixed(d < 10 ? 1 : 0)} d`);

/**
 * The Statistics tab (his words, 2026-12-20, nmxvvsfzn2d8): what is done, how often, by whom, on which days and at what time, and
 * whether it is going up or down. Everything comes from the log.
 */
export function StatsScreen({ data, lang }: { data: KajiData; lang: Lang }) {
  const work = workOf(data.tasks, data.estimates, data.members, data.settings);
  const sum = summary(data.log, data.members, data.now, undefined, work);
  const weeks = weekly(data.log, data.members, data.now, undefined, undefined, work);
  const all = choreStats(data.tasks, data.log, data.now, undefined, work);
  const rows = all.filter((r) => r.nAll > 0);
  // chores never logged are one line, not a card each: they are the candidates to drop or to rethink
  const never = all.filter((r) => r.nAll === 0);
  const name = (uid: string) => data.members.find((m) => m.uid === uid)?.name ?? '?';
  const w = L[lang];
  const found = findings(data.tasks, data.log, data.members, data.now);
  const parts = partMetrics(data.tasks, data.log, data.now).map((m, i) => ({ label: w.dayparts[i] ?? '', m })).filter((r) => r.m.n > 0);
  const per = personMetrics(data.tasks, data.log, data.now);
  const taskOf = (id: string) => data.tasks.find((x) => x.id === id);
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
              <small className="mut">{sum.byUid28[m.uid] ?? 0} {t(lang, 'statChores')} · {Math.round(sum.minutesByUid28[m.uid] ?? 0)} {t(lang, 'minutes')} · {(sum.tamaByUid28[m.uid] ?? 0).toFixed(1)} {t(lang, 'tama')}</small></div>
          ))}
        </div>
      </div>

      <h2 className="group-title">{t(lang, 'statWeeks')}</h2>
      <div className="panel kaji-bal">
        {([['byUid', t(lang, 'statChores')], ['minByUid', t(lang, 'minutes')], ['tamaByUid', t(lang, 'tama')]] as const).map(([k, unit]) => (
          <div key={k}>
            <small className="mut">{unit}</small>
            <WeekChart weeks={weeks} of={k} unit={unit} members={data.members} />
          </div>
        ))}
        <div className="kaji-legend">{data.members.map((m, i) => <span key={m.uid}><i className="kaji-dot" style={{ background: memberColor(i) }} /> {m.name}</span>)}</div>
      </div>

      <h2 className="group-title">{w.shows}</h2>
      <div className="panel kaji-bal">
        {found.length ? <ul className="kaji-findings">{found.map((f, i) => (
          <li key={i}>{f.kind === 'late' ? '🌙 ' : <b>{taskOf(f.taskId)?.icon} {taskName(taskOf(f.taskId), lang, f.taskId)}. </b>}{findingText(f, lang, name)}</li>
        ))}</ul> : <p className="kaji-line">{w.none}</p>}
        <small className="mut">{w.about.replace('{n}', String(MIN_N))}</small>
      </div>

      {parts.length ? <>
        <h2 className="group-title">{w.parts}</h2>
        <div className="panel kaji-bal">
          <MetricTable lang={lang} first={w.when} rows={parts} />
          <small className="mut">{w.partsAbout} {w.timeNote}</small>
        </div>
      </> : null}

      <h2 className="group-title">{t(lang, 'statChoresTitle')}</h2>
      <p className="mut kaji-line kaji-stat-about">{t(lang, 'statAbout')}</p>
      <ul className="kaji-stats">
        {rows.map((r) => {
          const up = r.trend.recent - r.trend.before;
          return (
            <li key={r.task.id} className="panel">
              <div className="kaji-stat-head"><span>{r.task.icon} {taskName(r.task, lang)}{r.legacy ? <small className="mut"> · {t(lang, r.task.removed ? 'removedLabel' : 'legacyChore')}</small> : null}</span>
                <b title={t(lang, 'statTrend')}>{r.n28}{up > 0 ? '\u00a0↑' : up < 0 ? '\u00a0↓' : ''}</b></div>
              <small className="mut">
                {t(lang, 'statEvery')} {days(r.gapDays)}
                {r.planEvery !== null ? ` · ${t(lang, 'statPlannedEvery')} ${days(r.planEvery)}` : ''}
                {r.catalogEvery !== null && r.planEvery !== null && Math.abs(r.catalogEvery - r.planEvery) > 0.5 ? ` (${t(lang, 'statWas')} ${days(r.catalogEvery)})` : ''}
                {r.meanMin !== null ? ` · ${Math.round(r.meanMin)} ${t(lang, 'minutes')}` : ''}
                {r.skipped28 ? ` · ${r.skipped28} ${t(lang, 'statSkipped')}` : ''}
              </small>
              {data.members.map((m, i) => (
                <small key={m.uid} className="mut"><i className="kaji-dot" style={{ background: memberColor(i) }} /> {m.name} {r.byUid[m.uid] ?? 0} {t(lang, 'statChores')} · {Math.round(r.minByUid[m.uid] ?? 0)} {t(lang, 'minutes')} · {(r.tamaByUid[m.uid] ?? 0).toFixed(1)} {t(lang, 'tama')}</small>
              ))}
              <small className="mut">{t(lang, 'statTotal')} {r.nAll}</small>
              <MetricTable lang={lang} first="" rows={data.members.flatMap((m, i) => { const x = per[r.task.id]?.[m.uid]; return x ? [{ label: m.name, color: memberColor(i), m: x }] : []; })} />
              {r.nAll ? <div className="kaji-stat-strips"><Strip counts={r.byDow} labels={DOW} title={t(lang, 'statWeekday')} /><Strip counts={r.byPart} labels={DAY_PARTS.map((p) => p.label)} title={t(lang, 'statTime')} /></div> : null}
            </li>
          );
        })}
      </ul>
      {never.length ? <div className="panel kaji-bal"><b>{t(lang, 'statNever')}</b><small className="mut">{never.map((r) => `${r.task.icon} ${taskName(r.task, lang)}`).join(' · ')}</small></div> : null}
    </>
  );
}
