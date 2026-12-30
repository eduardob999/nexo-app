import { useState } from 'react';
import { ConfirmButton } from '../../ConfirmButton';
import { Face } from '../../SleepFeedback';
import { CATEGORY_COLOR, DINNER_DISHES, DINNER_WASH } from './catalog';
import { CATEGORY_LABEL, faces, t } from './i18n';
import type { Category, Lang, TaskType } from './model';
import type { KajiActions, KajiData } from './ui';
import { blankTask, slug } from './quicklog';
import { canPutAway, removeChore, restoreChore } from './remove';
import { Scrim } from './Scrim';
import { freqText, taskName } from './view';
import { TimeField } from '../../TimeField';

const CATS = Object.keys(CATEGORY_LABEL) as Category[];

const blank = blankTask;

/** Whether a chore is limited to one person: the uid, or null for anyone. A list naming everyone is the same as anyone. */
export function onlyWho(who: string[] | undefined, members: { uid: string }[]): string | null {
  const w = (who ?? []).filter((u) => members.some((m) => m.uid === u));
  return w.length === 1 ? w[0]! : null;
}

/**
 * Who can do a chore: Anyone (the default) or one named person, which the planner and the day board respect. His words, 2026-12-15
 * (nmxnw94wgzmm): "There are some tasks that only one of us can do for now". One tap on the chore's own row, no sheet to open.
 */
function WhoPicker({ lang, data, who, onChange }: { lang: Lang; data: KajiData; who: string[] | undefined; onChange: (who: string[]) => void }) {
  const one = onlyWho(who, data.members);
  return (
    <span className="seg kaji-who" role="radiogroup" aria-label={t(lang, 'allowed')}>
      <button type="button" role="radio" aria-checked={one === null} aria-pressed={one === null} onClick={() => onChange([])} style={{ textTransform: 'none' }}>{t(lang, 'everyone')}</button>
      {data.members.map((m) => <button type="button" role="radio" key={m.uid} aria-checked={one === m.uid} aria-pressed={one === m.uid} onClick={() => onChange([m.uid])} style={{ textTransform: 'none' }}>{t(lang, 'onlyWho').replace('{n}', m.name)}</button>)}
    </span>
  );
}

/** The catalog, every field editable. Edits are saved with who made them. */
export function ChoresScreen({ data, actions, lang }: { data: KajiData; actions: KajiActions; lang: Lang }) {
  const [edit, setEdit] = useState<{ task: TaskType; isNew: boolean } | null>(null);
  const [survey, setSurvey] = useState(false);
  const [showGone, setShowGone] = useState(false);
  const gone = data.tasks.filter((x) => x.removed).sort((a, b) => (b.removed ?? 0) - (a.removed ?? 0));
  const mine = data.survey[data.me] ?? {};
  const unanswered = data.tasks.filter((x) => x.active && !x.once && mine[x.id] === undefined).length;
  return (
    <>
      <div className="panel kaji-chorebar">
        <button className="copy-main" onClick={() => setEdit({ task: blank(), isNew: true })}>+ {t(lang, 'add')}</button>
        <button className="chip-btn" onClick={() => setSurvey(true)}>{t(lang, 'baseline')}{unanswered ? ` (${unanswered})` : ''}</button>
      </div>
      <ul className="kaji-list panel">
        {data.tasks.filter((x) => !x.once && !x.removed).map((x) => (
          <li key={x.id} className={`kaji-item ${x.active ? '' : 'kaji-dim'}`}>
            <i className="kaji-bar" style={{ background: CATEGORY_COLOR[x.category] }} />
            <span className="kaji-ic">{x.icon}</span>
            <span className="kaji-main"><b>{taskName(x, lang)}</b>
              <small className="mut">{x.freq.adhoc ? t(lang, 'adhoc') : freqText(x.freq)} · {x.mode === 'fixed' ? t(lang, 'modeFixed') : `${x.priorMinutes} ${t(lang, 'minutes')}`}</small></span>
            <span className="kaji-end">
              <button className="chip-btn small" onClick={() => setEdit({ task: x, isNew: false })}>{t(lang, 'edit')}</button>
              {canPutAway(x) ? <ConfirmButton label={t(lang, 'remove')} ariaLabel={`${t(lang, 'remove')} ${taskName(x, lang)}`} onConfirm={() => removeChore(actions, lang, x, taskName(x, lang))} /> : null}
            </span>
            <WhoPicker lang={lang} data={data} who={x.who} onChange={(who) => { void actions.saveTask({ ...x, who }, x); }} />
          </li>
        ))}
      </ul>
      {gone.length ? (
        <>
          <div className="kaji-more-nav"><button type="button" className="chip-btn" aria-expanded={showGone} onClick={() => setShowGone(!showGone)}>{t(lang, 'removedChores')} ({gone.length})</button></div>
          {showGone ? (
            <ul className="kaji-list panel">
              {gone.map((x) => (
                <li key={x.id} className="kaji-item kaji-dim">
                  <span className="kaji-ic">{x.icon}</span>
                  <span className="kaji-main"><b>{taskName(x, lang)}</b></span>
                  <button type="button" className="chip-btn" onClick={() => restoreChore(actions, lang, x)}>{t(lang, 'putBack')}</button>
                </li>
              ))}
            </ul>
          ) : null}
        </>
      ) : null}
      {edit ? <EditSheet lang={lang} data={data} task={edit.task} isNew={edit.isNew} onClose={() => setEdit(null)}
        onSave={(task) => { void actions.saveTask(task, edit.isNew ? undefined : edit.task); setEdit(null); }} /> : null}
      {survey ? <Survey lang={lang} data={data} onClose={() => setSurvey(false)} onSave={(a) => { void actions.saveSurvey(a); setSurvey(false); }} /> : null}
    </>
  );
}

function EditSheet({ lang, data, task, isNew, onSave, onClose }: { lang: Lang; data: KajiData; task: TaskType; isNew: boolean; onSave: (t: TaskType) => void; onClose: () => void }) {
  const [x, setX] = useState<TaskType>(task);
  const set = (p: Partial<TaskType>) => setX({ ...x, ...p });
  const num = (v: string, d: number) => (v === '' ? d : Math.max(0, Number(v) || 0));
  const valid = x.names.en.trim();
  return (
    <Scrim onClose={onClose} hold={x !== task}>
      <form className="sheet kaji-sheet kaji-edit" role="dialog" aria-label={t(lang, 'edit')} onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => { e.preventDefault(); const names = { ...x.names, en: x.names.en.trim() };
          onSave({ ...x, names, id: x.id || `${slug(names.en)}-${Date.now().toString(36).slice(-3)}` }); }}>
        <span className="grab" />
        <b className="sheet-title">{isNew ? t(lang, 'add') : t(lang, 'edit')}</b>
        <label className="kaji-field"><span>{t(lang, 'name')}</span><input value={x.names.en} onChange={(e) => set({ names: { ...x.names, en: e.target.value } })} /></label>
        <div className="kaji-row">
          <label className="kaji-field"><span>{t(lang, 'icon')}</span><input value={x.icon} maxLength={4} onChange={(e) => set({ icon: e.target.value })} style={{ width: 64 }} /></label>
          <label className="kaji-field"><span>{t(lang, 'category')}</span>
            <select value={x.category} onChange={(e) => set({ category: e.target.value as Category })}>{CATS.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}</select></label>
        </div>
        <div className="kaji-field"><span>{t(lang, 'every')}</span>
          <div className="kaji-row">
            <input inputMode="numeric" value={x.freq.adhoc ? 0 : x.freq.times} onChange={(e) => { const times = num(e.target.value, 1); set({ freq: { ...x.freq, times, adhoc: times === 0 } }); }} aria-label={t(lang, 'times')} style={{ width: 60 }} />
            <span>{t(lang, 'times')}</span>
            <input inputMode="numeric" value={x.freq.perDays} onChange={(e) => set({ freq: { ...x.freq, perDays: Math.max(1, num(e.target.value, 1)) } })} aria-label={t(lang, 'days')} style={{ width: 60 }} />
            <span>{t(lang, 'days')}</span>
          </div>
        </div>
        <div className="kaji-field"><span>{t(lang, 'mode')}</span>
          <div className="seg" role="group"><button type="button" aria-pressed={x.mode === 'measured'} onClick={() => set({ mode: 'measured' })} style={{ textTransform: 'none' }}>{t(lang, 'modeMeasured')}</button>
            <button type="button" aria-pressed={x.mode === 'fixed'} onClick={() => set({ mode: 'fixed', window: x.window ?? { from: '18:00', to: '20:00' } })} style={{ textTransform: 'none' }}>{t(lang, 'modeFixed')}</button></div></div>
        <label className="kaji-field"><span>{t(lang, 'priorMinutes')}</span><input inputMode="numeric" value={x.priorMinutes} onChange={(e) => set({ priorMinutes: Math.max(1, num(e.target.value, 10)) })} style={{ width: 90 }} /></label>
        {x.mode === 'fixed' || x.window ? (
          <div className="kaji-row">
            <div className="kaji-field"><span>{t(lang, 'windowFrom')}</span><TimeField bare label={t(lang, 'windowFrom')} value={x.window?.from ?? '18:00'} onChange={(v) => set({ window: { from: v, to: x.window?.to ?? '20:00' } })} cancelLabel={t(lang, 'cancel')} /></div>
            <div className="kaji-field"><span>{t(lang, 'windowTo')}</span><TimeField bare label={t(lang, 'windowTo')} value={x.window?.to ?? '20:00'} onChange={(v) => set({ window: { from: x.window?.from ?? '18:00', to: v } })} cancelLabel={t(lang, 'cancel')} /></div>
          </div>
        ) : null}
        <div className="kaji-field"><span>{t(lang, 'allowed')}</span>
          <WhoPicker lang={lang} data={data} who={x.who} onChange={(who) => set({ who })} />
        </div>
        {x.category === 'kitchen' && x.id !== DINNER_WASH.taskId && x.id !== DINNER_DISHES.taskId && !x.meals && !x.windows && !x.after && !x.morningAfter ? (
          // his request, 2026-11-22: the sink is cleaned with the night wash by default; this is the switch to take it back out (null, kept by the migration)
          <label className="kaji-field kaji-check"><input type="checkbox" checked={Boolean(x.bundle)} onChange={(e) => set({ bundle: e.target.checked ? { ...(data.tasks.some((y) => y.id === DINNER_DISHES.taskId && y.active) ? DINNER_DISHES : DINNER_WASH) } : null })} /> <span>{t(lang, 'withDinnerWash')}</span></label>
        ) : null}
        <label className="kaji-field kaji-check"><input type="checkbox" checked={x.active} onChange={(e) => set({ active: e.target.checked })} /> <span>{t(lang, 'active')}</span></label>
        <div className="sheet-foot"><button type="button" className="chip-btn" onClick={onClose}>{t(lang, 'skip')}</button><button type="submit" className="copy-main" disabled={!valid}>{t(lang, 'save')}</button></div>
      </form>
    </Scrim>
  );
}

/** One tap per chore: how much do you mind it. Saved once, refined by the ratings afterwards. */
function Survey({ lang, data, onSave, onClose }: { lang: Lang; data: KajiData; onSave: (a: Record<string, number>) => void; onClose: () => void }) {
  const [before] = useState<Record<string, number>>(data.survey[data.me] ?? {});
  const [a, setA] = useState(before);
  const list = data.tasks.filter((x) => x.active && !x.once);
  return (
    <Scrim onClose={onClose} hold={Object.keys(a).some((k) => a[k] !== before[k])}>
      <div className="sheet kaji-sheet kaji-edit" role="dialog" aria-label={t(lang, 'baseline')} onClick={(e) => e.stopPropagation()}>
        <span className="grab" />
        <div><b className="sheet-title">{t(lang, 'baseline')}</b><p className="mut sheet-sub">{t(lang, 'baselineAbout')}</p></div>
        {list.map((x) => (
          <div key={x.id} className="kaji-survey">
            <span>{x.icon} {taskName(x, lang)}</span>
            <div className="faces kaji-mini" role="radiogroup" aria-label={taskName(x, lang)}>
              {faces(lang, 'facesMind').map((w, i) => (
                <button type="button" key={w} role="radio" aria-checked={a[x.id] === i + 1} title={w} className={`face ${a[x.id] === i + 1 ? 'on' : ''}`} onClick={() => setA({ ...a, [x.id]: i + 1 })}><Face v={5 - i} size={22} /></button>
              ))}
            </div>
          </div>
        ))}
        <div className="sheet-foot"><button type="button" className="chip-btn" onClick={onClose}>{t(lang, 'skip')}</button><button type="button" className="copy-main" onClick={() => onSave(a)}>{t(lang, 'save')}</button></div>
      </div>
    </Scrim>
  );
}
