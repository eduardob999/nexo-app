import { useEffect, useState } from 'react';
import { type AwardLists, inReach } from './awards';
import { balance, seasonTotals } from './burden';
import { seasonOf, WEEK } from './cycles';
import { awayDays } from './home';
import { watchAwardLists } from './store';
import { dayKey } from './time';
import { askRates, dataQuestions, drifted, maturity } from './adapt';
import { t } from './i18n';
import type { Lang } from './model';
import type { KajiData } from './ui';
import { dateRange, memberColor, taskName } from './view';

/** One row of beads per person. A bead is one tama while the rows fit; past that each bead is worth 2, 5, 10 and so on, and the note says so. */
function Abacus({ rows }: { rows: { name: string; color: string; burden: number; share: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.burden));
  const W = 330, R = 8.5;
  const fit = Math.floor((W - 40) / (R * 2 + 1.2));
  const per = [1, 2, 5, 10, 20, 50].find((u) => max / u <= fit) ?? 100;
  return (
    <svg className="kaji-abacus" viewBox={`0 0 ${W} ${rows.length * 52 + 22}`} role="img" aria-label={rows.map((r) => `${r.name} ${r.burden.toFixed(1)}`).join(', ')}>
      {rows.map((r, k) => {
        const y = 28 + k * 52;
        const beads = Math.floor(r.burden / per);
        const frac = r.burden / per - beads;
        return (
          <g key={r.name}>
            <line x1="6" x2={W - 6} y1={y} y2={y} stroke="var(--edge)" strokeWidth="2" strokeLinecap="round" />
            {Array.from({ length: beads }, (_, i) => <circle key={i} cx={20 + i * (R * 2 + 1.2)} cy={y} r={R} fill={r.color} />)}
            {frac > 0.05 ? <circle cx={20 + beads * (R * 2 + 1.2)} cy={y} r={R * (0.45 + 0.55 * frac)} fill={r.color} opacity={0.45} /> : null}
            <text x="8" y={y - 14} fontSize="12" fill="var(--muted)">{r.name}  {r.burden.toFixed(1)}</text>
          </g>
        );
      })}
      <text x={W - 8} y={rows.length * 52 + 16} fontSize="11" textAnchor="end" fill="var(--muted)">1 ● = {per} tama</text>
    </svg>
  );
}

export function BalanceScreen({ data, lang }: { data: KajiData; lang: Lang }) {
  const b = balance(data.log, data.tasks, data.estimates, data.members, data.now, data.settings, awayDays(data.presence, data.members.map((m) => m.uid), data.now));
  const cy = b.cycle;
  // Last season is added up while all of it is on the phone, and read from what was saved when it closed after that.
  const prev = seasonOf(cy.seasonStart - 1);
  const here = inReach(prev.start, data.now);
  const [closed, setClosed] = useState<AwardLists['seasons']>(undefined);
  useEffect(() => (here ? undefined : watchAwardLists(data.hid, (x) => setClosed(x.seasons))), [here, data.hid]);
  const prevTotals = here ? seasonTotals(data.log, data.tasks, data.estimates, data.members, prev.start, data.settings) : closed?.[dayKey(prev.start)] ?? {};
  const prevSum = Object.values(prevTotals).reduce((a, v) => a + v, 0);
  const seasonNow = data.members.map((m) => ({ m, v: b.cycle.seasonRaw[m.uid] ?? 0 }));
  const rows = data.members.map((m, i) => ({ name: m.name, color: memberColor(i), burden: b.perUid[m.uid]?.burden ?? 0, share: b.target[m.uid] ?? 0 }));
  const lead = [...data.members].sort((x, y) => (b.diff[y.uid] ?? 0) - (b.diff[x.uid] ?? 0))[0];
  const gap = lead ? b.diff[lead.uid] ?? 0 : 0;
  // His choice, 2026-12-20 (nmxvx86tcbnd): numbers that pass 100%. 100% is that person's fair part of the tama, so 155 and 194
  // of 349 read as 89% and 111%, and the distance between them shows.
  const fair = data.members.map((m) => { const due = b.total * (b.target[m.uid] ?? 0); return { m, pct: due ? Math.round(((b.perUid[m.uid]?.burden ?? 0) / due) * 100) : null }; });
  const byId = new Map(data.tasks.map((x) => [x.id, x]));
  const learning = data.tasks.filter((x) => x.active && !x.freq.adhoc && x.mode === 'measured').map((x) => {
    const est = data.estimates[x.id];
    const mat = est ? maturity(est, x, data.log, data.now) : 'new';
    return { x, est, rate: askRates(mat, drifted(data.log, x.id), x, data.settings).timer };
  });
  return (
    <>
      <div className="panel kaji-bal">
        <div className="kaji-bal-head"><span className="kicker">{`${t(lang, 'weekWord')} ${cy.weekOfSeason} ${t(lang, 'weekOf')} · ${t(lang, 'seasonWord')} ${cy.seasonNumber}`.toUpperCase()}</span><span className="mut">{t(lang, 'shareOfTama')}</span></div>
        <div className="kaji-shares">{fair.map(({ m, pct }, i) => <div key={m.uid}><i className="kaji-dot" style={{ background: memberColor(i) }} /> {m.name} <b className="kaji-pct">{pct === null ? '–' : `${pct}%`}</b></div>)}</div>
        <p className="mut kaji-line">{dateRange(cy.weekStart, cy.weekStart + WEEK - 1)} · {t(lang, 'shareAbout')}</p>
        <Abacus rows={rows} />
        <p className="mut kaji-line">{b.total === 0 ? t(lang, 'even') : Math.abs(gap) < 1 ? t(lang, 'even') : `${lead?.name} ${t(lang, 'ahead')} +${gap.toFixed(1)} ${t(lang, 'tama')}`}</p>
        <p className="mut kaji-line">{t(lang, 'carryAbout')}{data.members.map((m) => ` ${m.name} ${t(lang, 'carryIn')} ${(b.carry[m.uid] ?? 0) >= 0 ? '+' : ''}${(b.carry[m.uid] ?? 0).toFixed(1)}.`).join('')}</p>
        <p className="mut kaji-line">{t(lang, 'thisSeason')}: {seasonNow.map(({ m, v }) => `${m.name} ${v.toFixed(1)}`).join(' · ')}{prevSum > 0 ? ` · ${t(lang, 'lastSeason')}: ${data.members.map((m) => `${m.name} ${(prevTotals[m.uid] ?? 0).toFixed(1)}`).join(' · ')}` : ''}</p>
        <div className="kaji-cols">
          {data.members.map((m, i) => (
            <div key={m.uid}><i className="kaji-dot" style={{ background: memberColor(i) }} /> <b>{m.name}</b>
              <small className="mut">{Math.round((b.perUid[m.uid]?.minutes ?? 0))} {t(lang, 'minutes')} · {t(lang, 'credit')} {(b.perUid[m.uid]?.credit ?? 0).toFixed(1)}{(b.perUid[m.uid]?.karma ?? 0) > 0.05 ? ` · ${t(lang, 'karma')} ${(b.perUid[m.uid]?.karma ?? 0).toFixed(1)}` : ''}</small></div>
          ))}
        </div>
      </div>
      <h2 className="group-title">{t(lang, 'dataQuestions')}</h2>
      <div className="panel kaji-bal">
        <b className="kaji-pct">{dataQuestions(data.log, data.now)}</b>
        <ul className="kaji-learn">
          {learning.slice(0, 12).map(({ x, est, rate }) => (
            <li key={x.id}><span>{x.icon} {taskName(byId.get(x.id), lang)}</span>
              <small className="mut">{est && est.n ? `${Math.round(est.meanMin)} ${t(lang, 'minutes')}, ${t(lang, 'timedTimes').replace('{n}', String(est.n))}` : `~${x.priorMinutes} ${t(lang, 'minutes')}, ${t(lang, 'neverTimed')}`} · {t(lang, 'asksShare').replace('{p}', String(Math.round(rate * 100)))}</small></li>
          ))}
        </ul>
      </div>
    </>
  );
}
