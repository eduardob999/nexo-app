import { useState } from 'react';
import { Face } from '../../SleepFeedback';
import { MinutesPicker } from '../../MinutesPicker';
import { faces, t } from './i18n';
import { CATEGORY_LABEL } from './i18n';
import type { Category, Lang, TaskType } from './model';
import { newTaskFrom, type Kind } from './quicklog';
import { spanText } from './timer';
import { Scrim } from './Scrim';
import { setShare, splitTime } from './splitTime';
import type { Ratings } from './ui';

/** One more chore done in the same go: its share of the time and its own ratings. */
export interface Part { task: TaskType; minutes: number; ratings: Ratings }

function Faces({ lang, value, onChange }: { lang: Lang; value: Ratings; onChange: (r: Ratings) => void }) {
  const row = (key: 'effort' | 'dislike' | 'enjoyment', label: string, scale: 'facesHard' | 'facesMind' | 'facesLike') => (
    <div>
      <p className="mut sheet-sub">{label}</p>
      <div className="faces" role="radiogroup" aria-label={label}>
        {faces(lang, scale).map((w, i) => (
          <button type="button" key={w} role="radio" aria-checked={value[key] === i + 1} className={`face ${value[key] === i + 1 ? 'on' : ''}`}
            onClick={() => { const next = { ...value }; if (value[key] === i + 1) delete next[key]; else next[key] = i + 1; onChange(next); }}><Face v={scale === 'facesLike' ? i + 1 : 5 - i} /><small>{w}</small></button>
        ))}
      </div>
    </div>
  );
  return (
    <>
      {row('effort', t(lang, 'effort'), 'facesHard')}
      {row('dislike', t(lang, 'mind'), 'facesMind')}
      {row('enjoyment', t(lang, 'enjoy'), 'facesLike')}
      <label className="kaji-field"><span>{t(lang, 'comment')}</span><textarea rows={2} maxLength={500} value={value.note ?? ''} placeholder={t(lang, 'commentHint')} onChange={(e) => onChange({ ...value, note: e.target.value })} /></label>
    </>
  );
}

/** Something was entered or changed, so closing the sheet without Save would lose it. */
export const wasRated = (from: Ratings | undefined, r: Ratings): boolean =>
  (['effort', 'dislike', 'enjoyment'] as const).some((k) => r[k] !== from?.[k]) || (r.note ?? '').trim() !== (from?.note ?? '').trim();

/** Three faces, each optional, and one tap to skip them all. Other chores can be added: the time is then shared between them, each rated on its own. */
export function RateSheet({ lang, task, onSave, onSkip, initial, later, minutes, onMinutes, also, tasks = [], usual }: { lang: Lang; task: TaskType; onSave: (r: Ratings, also: TaskType[], split?: { main: number; parts: Part[] }) => void; /** Chores the comment says were done too. */ also?: ((note: string | undefined) => TaskType[]) | undefined; onSkip: () => void; initial?: Ratings; later?: boolean; minutes?: number; onMinutes?: (m: number) => void; /** Chores that can be added to this one. */ tasks?: TaskType[]; /** Usual minutes of a chore, the weight its share starts from. */ usual?: (x: TaskType) => number }) {
  const [r, setR] = useState<Ratings>(initial ?? {});
  const [picked, setPicked] = useState<string[]>([]);
  const [parts, setParts] = useState<{ task: TaskType; ratings: Ratings }[]>([]);
  const [shares, setShares] = useState<number[]>([]);        // this chore first, then each added one
  const total = minutes ?? 0;
  // The total can change under the shares (the clock was fixed): they keep their proportions.
  const now = parts.length ? (shares.reduce((a, b) => a + b, 0) === total ? shares : splitTime(total, shares)) : [total];
  const weight = (x: TaskType) => Math.max(1, usual ? usual(x) : x.priorMinutes);
  const reshare = (list: { task: TaskType }[]) => setShares(splitTime(total, [task, ...list.map((p) => p.task)].map(weight)));
  const add = (id: string) => {
    const found = tasks.find((x) => x.id === id);
    if (!found) return;
    const next = [...parts, { task: found, ratings: {} }];
    setParts(next); reshare(next); setPicked(picked.filter((p) => p !== id));
  };
  const drop = (i: number) => { const next = parts.filter((_, n) => n !== i); setParts(next); reshare(next); };
  const left = tasks.filter((x) => x.active && x.id !== task.id && !parts.some((p) => p.task.id === x.id));
  const [firstMinutes] = useState(minutes);
  // On the later sheet a changed time is only saved with Save; the other two keep it whichever way the sheet closes.
  const entered = parts.length > 0 || picked.length > 0 || (later === true && minutes !== firstMinutes) || wasRated(initial, r);
  // The words of an earlier comment were already answered when it was written.
  const offered = (also && r.note !== initial?.note ? also(r.note) : []).filter((x) => !parts.some((p) => p.task.id === x.id));
  const share = (i: number, name: string) => (
    <div className="kaji-field"><span>{t(lang, 'tookMin')}</span><MinutesPicker value={now[i] ?? 1} onChange={(m) => setShares(setShare(now, i, m))} unit={t(lang, 'minutes')} label={`${name}: ${t(lang, 'tookMin')}`} /></div>
  );
  return (
    <Scrim onClose={onSkip} hold={entered}>
      <div className="sheet kaji-sheet" role="dialog" aria-label={t(lang, 'rateTitle')} onClick={(e) => e.stopPropagation()}>
        <span className="grab" />
        <b className="sheet-title">{task.icon} {task.names[lang]}</b>
        {minutes !== undefined && onMinutes ? (
          <div className="kaji-field"><span>{t(lang, parts.length ? 'totalTime' : 'tookMin')} · {t(lang, 'fixClock')}</span>
            <MinutesPicker value={minutes} onChange={(m) => onMinutes(Math.max(parts.length + 1, m))} unit={t(lang, 'minutes')} label={t(lang, parts.length ? 'totalTime' : 'tookMin')} /></div>
        ) : null}
        {parts.length ? share(0, task.names[lang]) : null}
        <Faces lang={lang} value={r} onChange={setR} />
        {parts.map((p, i) => (
          <section className="kaji-part" key={p.task.id} aria-label={p.task.names[lang] || p.task.names.en}>
            <div className="kaji-part-head"><b className="sheet-title">{p.task.icon} {p.task.names[lang] || p.task.names.en}</b>
              <button type="button" className="chip-btn small" onClick={() => drop(i)}>{t(lang, 'remove')}</button></div>
            {share(i + 1, p.task.names[lang] || p.task.names.en)}
            <Faces lang={lang} value={p.ratings} onChange={(v) => setParts(parts.map((x, n) => (n === i ? { ...x, ratings: v } : x)))} />
          </section>
        ))}
        {minutes !== undefined && left.length && total > parts.length + 1 ? (
          <label className="kaji-field kaji-add"><span>{t(lang, 'addAlong')}</span>
            <select value="" onChange={(e) => add(e.target.value)}>
              <option value="">+</option>
              {left.map((x) => <option key={x.id} value={x.id}>{x.icon} {x.names[lang] || x.names.en}</option>)}
            </select></label>
        ) : null}
        {offered.length ? (
          <div className="kaji-also" role="group" aria-label={t(lang, 'alsoLog')}>
            <p className="mut sheet-sub">{t(lang, 'alsoLog')}</p>
            <div className="kaji-chips">
              {offered.map((x) => { const on = picked.includes(x.id); return <button type="button" key={x.id} className="chip-btn" aria-pressed={on} onClick={() => setPicked(on ? picked.filter((p) => p !== x.id) : [...picked, x.id])}>{on ? '✓' : '+'} {x.names[lang] || x.names.en}</button>; })}
            </div>
          </div>
        ) : null}
        {later ? null : <p className="mut sheet-sub">{t(lang, 'rateLater')}</p>}
        <div className="sheet-foot">
          <button type="button" className="chip-btn" onClick={onSkip}>{t(lang, 'skip')}</button>
          <button type="button" className="copy-main" onClick={() => onSave(r, offered.filter((x) => picked.includes(x.id)), parts.length ? { main: now[0]!, parts: parts.map((p, i) => ({ ...p, minutes: now[i + 1]! })) } : undefined)}>{t(lang, 'save')}</button>
        </div>
      </div>
    </Scrim>
  );
}

/** "How long, about?" with the last answers as one-tap chips and a picker for anything else. */
export function HowLongSheet({ lang, task, choices, about, onPick, onCancel }: { lang: Lang; task: TaskType; choices: number[]; /** Said above the question, when the timer was left running. */ about?: string; onPick: (m: number) => void; onCancel: () => void }) {
  const [n, setN] = useState(choices[0] ?? 25);
  return (
    <Scrim onClose={onCancel}>
      <form className="sheet kaji-sheet" role="dialog" aria-label={t(lang, 'howLong')} onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); onPick(n); }}>
        <span className="grab" />
        <b className="sheet-title">{task.icon} {task.names[lang]}</b>
        {about ? <p className="sheet-sub">{about}</p> : null}
        <p className="mut sheet-sub">{t(lang, 'howLong')}</p>
        <div className="kaji-chips">
          {choices.map((m) => <button type="button" key={m} className="chip-btn" onClick={() => onPick(m)}>{m} {t(lang, 'minutes')}</button>)}
        </div>
        <MinutesPicker value={n} onChange={setN} unit={t(lang, 'minutes')} label={t(lang, 'howLong')} />
        <div className="sheet-foot"><button type="button" className="chip-btn" onClick={onCancel}>{t(lang, 'cancel')}</button><button type="submit" className="copy-main">{t(lang, 'save')}</button></div>
      </form>
    </Scrim>
  );
}

/** Pick a chore that was done, planned or not. */
export function LogSheet({ lang, tasks, onPick, onCancel }: { lang: Lang; tasks: TaskType[]; onPick: (task: TaskType) => void; onCancel: () => void }) {
  return (
    <Scrim onClose={onCancel}>
      <div className="sheet kaji-sheet" role="dialog" aria-label={t(lang, 'logAChore')} onClick={(e) => e.stopPropagation()}>
        <span className="grab" />
        <div><b className="sheet-title">{t(lang, 'logAChore')}</b><p className="mut sheet-sub">{t(lang, 'logAbout')}</p></div>
        <div className="kaji-pick">
          {tasks.filter((x) => x.active).map((x) => (
            <button key={x.id} type="button" className="kaji-pickrow" onClick={() => onPick(x)}><span className="kaji-ic">{x.icon}</span><span>{x.names[lang]}</span></button>
          ))}
        </div>
      </div>
    </Scrim>
  );
}

/** The timer is stopped: what kind of task was it? One from the list, a new one, or a one-off. */
export function KindSheet({ lang, tasks, minutes, now, onPick, onCancel }: { lang: Lang; tasks: TaskType[]; minutes: number; now: number; onPick: (k: Kind) => void; onCancel: () => void }) {
  const [mode, setMode] = useState<'menu' | 'existing' | 'new' | 'custom'>('menu');
  const [name, setName] = useState('');
  const [icon, setIcon] = useState('🧹');
  const [cat, setCat] = useState<Category>('rooms');
  const cats = Object.keys(CATEGORY_LABEL) as Category[];
  const ok = name.trim().length > 0;
  return (
    <Scrim onClose={onCancel}>
      <div className="sheet kaji-sheet" role="dialog" aria-label={t(lang, 'whatDone')} onClick={(e) => e.stopPropagation()}>
        <span className="grab" />
        <div><b className="sheet-title">{t(lang, 'whatDone')}</b><p className="mut sheet-sub">{t(lang, 'tookMin')} {spanText(minutes)}</p></div>
        {mode === 'menu' ? (
          <div className="kaji-pick">
            <button type="button" className="kaji-pickrow" onClick={() => setMode('existing')}><span className="kaji-ic">📋</span><span>{t(lang, 'existingChore')}</span></button>
            <button type="button" className="kaji-pickrow" onClick={() => setMode('new')}><span className="kaji-ic">➕</span><span>{t(lang, 'newChore')}</span></button>
            <button type="button" className="kaji-pickrow" onClick={() => setMode('custom')}><span className="kaji-ic">✏️</span><span>{t(lang, 'customChore')}</span></button>
          </div>
        ) : null}
        {mode === 'existing' ? (
          <div className="kaji-pick">
            {tasks.filter((x) => x.active).map((x) => (
              <button key={x.id} type="button" className="kaji-pickrow" onClick={() => onPick({ kind: 'existing', taskId: x.id })}><span className="kaji-ic">{x.icon}</span><span>{x.names[lang] || x.names.en}</span></button>
            ))}
          </div>
        ) : null}
        {mode === 'new' || mode === 'custom' ? (
          <form className="kaji-form" onSubmit={(e) => { e.preventDefault(); if (!ok) return; onPick(mode === 'new' ? { kind: 'new', task: newTaskFrom(name, icon, cat, minutes, now) } : { kind: 'custom', name: name.trim() }); }}>
            <p className="mut sheet-sub">{t(lang, mode === 'new' ? 'newChoreHint' : 'customHint')}</p>
            <label className="kaji-field"><span>{t(lang, mode === 'new' ? 'name' : 'customName')}</span><input value={name} maxLength={80} autoFocus onChange={(e) => setName(e.target.value)} /></label>
            {mode === 'new' ? (
              <div className="kaji-row">
                <label className="kaji-field"><span>{t(lang, 'icon')}</span><input value={icon} maxLength={4} onChange={(e) => setIcon(e.target.value)} style={{ width: 64 }} /></label>
                <label className="kaji-field"><span>{t(lang, 'category')}</span>
                  <select value={cat} onChange={(e) => setCat(e.target.value as Category)}>{cats.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}</select></label>
              </div>
            ) : null}
            <div className="sheet-foot"><button type="button" className="chip-btn" onClick={() => setMode('menu')}>{t(lang, 'back')}</button><button type="submit" className="copy-main" disabled={!ok}>{t(lang, 'saveLog')}</button></div>
          </form>
        ) : null}
        <div className="sheet-foot">
          {mode === 'existing' ? <button type="button" className="chip-btn" onClick={() => setMode('menu')}>{t(lang, 'back')}</button> : null}
          <button type="button" className="chip-btn" onClick={onCancel}>{t(lang, 'cancel')}</button>
        </div>
      </div>
    </Scrim>
  );
}
