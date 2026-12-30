import { useEffect, useMemo, useRef, useState } from 'react';
import './awards.css';
import { type Award, type AwardLists, DEFAULT_PRIZES, DEFAULT_RULES, finishedPeriods, heavyPrepDay, parseLines, type Period, REST_PRIZE, withAwards } from './awards';
import { weekStart } from './cycles';
import { t } from './i18n';
import type { Lang } from './model';
import { saveAward, saveAwardLists, watchAwardLists, watchAwards } from './store';
import { dayKey } from './time';
import type { KajiData } from './ui';
import { memberColor } from './view';

const SIZE = 240;
const INKS = ['#1d1d1f', '#c0392b', '#1f6fb2', '#2e8b57', '#ffffff'];

/** The blank medal: a ribbon and a gold disc, so a few strokes with a finger already look like one. */
function blank(g: CanvasRenderingContext2D) {
  g.clearRect(0, 0, SIZE, SIZE);
  g.fillStyle = '#b5443c';
  g.beginPath(); g.moveTo(70, 0); g.lineTo(110, 0); g.lineTo(135, 70); g.lineTo(100, 80); g.fill();
  g.fillStyle = '#2f5f8f';
  g.beginPath(); g.moveTo(170, 0); g.lineTo(130, 0); g.lineTo(105, 70); g.lineTo(140, 80); g.fill();
  g.fillStyle = '#e9bd4b'; g.strokeStyle = '#b98a1e'; g.lineWidth = 5;
  g.beginPath(); g.arc(120, 148, 86, 0, Math.PI * 2); g.fill(); g.stroke();
}

function MedalPad({ lang, onSave, onCancel }: { lang: Lang; onSave: (png: string) => void; onCancel: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [ink, setInk] = useState(INKS[0] as string);
  const [drawn, setDrawn] = useState(false);
  useEffect(() => { const g = ref.current?.getContext('2d'); if (g) blank(g); }, []);
  const at = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * SIZE, y: ((e.clientY - r.top) / r.height) * SIZE };
  };
  const line = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const g = ref.current?.getContext('2d'), from = last.current;
    if (!g || !from) return;
    const to = at(e);
    g.strokeStyle = ink; g.lineWidth = 6; g.lineCap = 'round';
    g.beginPath(); g.moveTo(from.x, from.y); g.lineTo(to.x + 0.01, to.y); g.stroke();
    last.current = to;
  };
  return (
    <div className="aw-pad">
      <canvas ref={ref} width={SIZE} height={SIZE} aria-label={t(lang, 'drawMedal')}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); last.current = at(e); line(e); setDrawn(true); }}
        onPointerMove={line} onPointerUp={() => { last.current = null; }} onPointerCancel={() => { last.current = null; }} />
      <div className="aw-row">{INKS.map((c, i) => <button key={c} type="button" className="aw-ink" aria-label={`${t(lang, 'ink')} ${i + 1}`} aria-pressed={ink === c} style={{ background: c }} onClick={() => setInk(c)} />)}</div>
      <div className="aw-row">
        <button type="button" className="chip-btn" disabled={!drawn} onClick={() => { const c = ref.current; if (c) onSave(c.toDataURL('image/png')); }}>{t(lang, 'save')}</button>
        <button type="button" className="chip-btn" onClick={() => { const g = ref.current?.getContext('2d'); if (g) blank(g); setDrawn(false); }}>{t(lang, 'clearDrawing')}</button>
        <button type="button" className="chip-btn" onClick={onCancel}>{t(lang, 'cancel')}</button>
      </div>
    </div>
  );
}

/** A list both can read, and edit as plain lines. */
function EditableList({ lang, title, about, items, onSave }: { lang: Lang; title: string; about: string; items: string[]; onSave: (x: string[]) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <>
      <h2 className="group-title">{title}</h2>
      <div className="panel aw-panel">
        <p className="mut kaji-line">{draft === null ? about : t(lang, 'onePerLine')}</p>
        {draft === null ? <ol className="aw-list">{items.map((x, i) => <li key={i}>{x}</li>)}</ol>
          : <textarea className="aw-edit" rows={Math.min(16, items.length * 2 + 2)} value={draft} aria-label={title} onChange={(e) => setDraft(e.target.value)} />}
        <div className="aw-row">
          {draft === null ? <button type="button" className="chip-btn" onClick={() => setDraft(items.join('\n'))}>{t(lang, 'edit')}</button> : <>
            <button type="button" className="chip-btn" disabled={!parseLines(draft).length} onClick={() => { onSave(parseLines(draft)); setDraft(null); }}>{t(lang, 'save')}</button>
            <button type="button" className="chip-btn" onClick={() => setDraft(null)}>{t(lang, 'cancel')}</button></>}
        </div>
      </div>
    </>
  );
}

export function AwardsScreen({ data, lang }: { data: KajiData; lang: Lang }) {
  const { hid, me, members, log, tasks, estimates, settings, presence, now } = data;
  const [saved, setSaved] = useState<Award[] | null>(null);
  const [lists, setLists] = useState<AwardLists>({});
  const [drawing, setDrawing] = useState<string | null>(null);
  const [part, setPart] = useState<'winners' | 'rules' | 'prizes'>('winners');
  const [failed, setFailed] = useState(false);
  useEffect(() => watchAwards(hid, setSaved), [hid]);
  useEffect(() => watchAwardLists(hid, setLists), [hid]);
  const week = weekStart(now);
  // `week` stands in for `now`: only a new week changes which periods are finished
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const periods = useMemo(() => finishedPeriods({ log, tasks, estimates, members, settings, presence, now }), [log, tasks, estimates, members, settings, presence, week]);
  const rows = withAwards(periods, saved ?? []);
  const run = (w: Promise<void>) => { setFailed(false); w.catch(() => setFailed(true)); };
  const put = (p: Period, x: Partial<Award>) => { if (p.winner) run(saveAward(hid, { ...x, id: p.id, kind: p.kind, start: p.start, winner: p.winner })); };
  // The log kept on screen is 120 days, so a season's winner is written down the first time it is seen, or it could not be worked out later.
  const kept = useRef(new Set<string>());
  useEffect(() => {
    if (!saved) return;
    for (const p of periods) {
      if (p.kind !== 'season' || !p.winner || saved.some((a) => a.id === p.id) || kept.current.has(p.id)) continue;
      kept.current.add(p.id);
      void saveAward(hid, { id: p.id, kind: p.kind, start: p.start, winner: p.winner }).catch(() => {});
    }
  }, [saved, periods, hid]);
  const name = (uid?: string | null) => members.find((m) => m.uid === uid)?.name ?? '';
  const prizes = lists.prizes ?? DEFAULT_PRIZES;
  const only = prizes.length === 1 ? prizes[0] : undefined;
  const heavy = heavyPrepDay(data);
  return (
    <>
      <div className="seg kaji-tabs kaji-nav" role="tablist" style={{ '--kaji-cols': 3 } as React.CSSProperties}>
        {(['winners', 'rules', 'prizes'] as const).map((k) => <button key={k} role="tab" aria-pressed={part === k} onClick={() => setPart(k)} style={{ textTransform: 'capitalize' }}>{t(lang, k)}</button>)}
      </div>
      {failed ? <p className="aw-fail" role="alert">{t(lang, 'awardFailed')}</p> : null}
      {part === 'winners' && saved && !rows.length ? <p className="empty">{t(lang, 'noWinners')}</p> : null}
      {part !== 'winners' ? null : saved ? rows.map(({ p, a }) => (
        <div key={p.id} className={`panel aw-panel aw-${p.kind}`}>
          <div className="aw-head">
            {a?.medal?.startsWith('data:image/png') ? <img src={a.medal} width="84" height="84" alt={`${t(lang, 'medalBy')} ${name(a.medalBy)}`} /> : null}
            <div>
              <span className="kicker">{(p.kind === 'week' ? `${t(lang, 'weekWord')} ${p.week} · ${t(lang, 'seasonWord')} ${p.season}` : `${t(lang, 'seasonWord')} ${p.season}`).toUpperCase()}</span>
              <b className="aw-name">{p.winner ? <><i className="kaji-dot" style={{ background: memberColor(members.findIndex((m) => m.uid === p.winner)) }} /> {name(p.winner)} {t(lang, 'won')}</> : t(lang, 'even')}</b>
              <small className="mut">{dayKey(p.start)} – {dayKey(p.end - 1)}{a?.medal ? ` · ${t(lang, 'medalBy')} ${name(a.medalBy)}` : ''}</small>
            </div>
          </div>
          {p.winner && me !== p.winner ? (drawing === p.id
            ? <MedalPad lang={lang} onCancel={() => setDrawing(null)} onSave={(medal) => { put(p, { medal, medalBy: me, medalAt: Date.now() }); setDrawing(null); }} />
            : <div className="aw-row"><button type="button" className="chip-btn" onClick={() => setDrawing(p.id)}>{t(lang, a?.medal ? 'redrawMedal' : 'drawMedal')}</button></div>) : null}
          {p.winner && me === p.winner && !a?.medal ? <p className="mut kaji-line">{t(lang, 'medalWaiting')}</p> : null}
          {p.winner && me === p.winner && !a?.usedAt && only !== undefined ? (
            <div className="aw-row"><span className="kaji-line">{t(lang, 'prize')} · <b>{only}</b></span>
              <button type="button" className="chip-btn" disabled={only === REST_PRIZE && heavy} onClick={() => put(p, { prize: only, prizeAt: Date.now(), usedAt: Date.now() })}>{t(lang, only === REST_PRIZE && heavy ? 'heavyDay' : 'takeToday')}</button></div>
          ) : p.winner && me === p.winner && !a?.usedAt ? (
            <label className="aw-prize">{t(lang, 'prize')}
              <select value={a?.prize ?? ''} onChange={(e) => put(p, { prize: e.target.value, prizeAt: Date.now() })}>
                <option value="" disabled>{t(lang, 'pickPrize')}</option>
                {(a?.prize && !prizes.includes(a.prize) ? [a.prize, ...prizes] : prizes).map((x) => <option key={x}>{x}</option>)}
              </select></label>
          ) : a?.prize ? <p className="kaji-line">{t(lang, 'prize')} · <b>{a.prize}</b></p> : null}
          {a?.prize && (only === undefined || a.usedAt) ? <div className="aw-row">
            {a.usedAt ? <span className="mut">{t(lang, 'prizeUsed')} {dayKey(a.usedAt)}</span> : null}
            {me === p.winner ? <button type="button" className="chip-btn" disabled={!a.usedAt && a.prize === REST_PRIZE && heavy} onClick={() => put(p, { usedAt: a.usedAt ? null : Date.now() })}>{t(lang, a.usedAt ? 'undo' : !a.usedAt && a.prize === REST_PRIZE && heavy ? 'heavyDay' : 'markUsed')}</button> : null}
          </div> : null}
        </div>
      )) : <p className="empty">{t(lang, 'loading')}</p>}
      {part === 'rules' ? <EditableList lang={lang} title={t(lang, 'rules')} about={t(lang, 'rulesAbout')} items={lists.rules ?? DEFAULT_RULES} onSave={(rules) => run(saveAwardLists(hid, { rules }))} /> : null}
      {part === 'prizes' ? <EditableList lang={lang} title={t(lang, 'prizes')} about={t(lang, lists.prizes ? 'prizesAbout' : 'prizesProposed')} items={prizes} onSave={(x) => run(saveAwardLists(hid, { prizes: x }))} /> : null}
    </>
  );
}
