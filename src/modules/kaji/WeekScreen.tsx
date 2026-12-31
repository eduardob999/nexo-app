import { usePersisted } from '../../persist';
import { useState } from 'react';
import { t } from './i18n';
import { dayBoard } from './board';
import type { Lang, PlannedItem, TaskType } from './model';
import { newTaskFrom } from './quicklog';
import { candidateSlots } from './planner';
import { Scrim } from './Scrim';
import { clockLabel, dayStart } from './time';
import type { KajiActions, KajiData } from './ui';
import { memberColor, taskName, withNames } from './view';

const WD = { en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], es: ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'], ja: ['日', '月', '火', '水', '木', '金', '土'] } as const;

/** `merged`: drawn under Kaji's Today list, so today's planned chores (already listed there) are left out and only its one-offs stay. */
export function WeekScreen({ data, lang, actions, merged = false }: { data: KajiData; lang: Lang; actions: KajiActions; merged?: boolean }) {
  const [open, setOpen] = useState<PlannedItem | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [name, setName] = usePersisted('kaji-week-task');
  const byId = new Map(data.tasks.map((x) => [x.id, x]));
  const days = dayBoard(data.plan, data.tasks, data.log, data.members, data.now).map((d, i) => (merged && i === 0 ? { ...d, rows: d.rows.filter((r) => !r.item) } : d));
  const today = days[0]?.day;
  const bonus = Math.round((data.settings.pickBonus ?? 0.2) * 100);
  const add = (day: string) => {
    if (!name.trim()) return;
    void actions.saveTask({ ...newTaskFrom(name, '', 'tidy', 15, Date.now()), once: day });
    setName(''); setAdding(null);
  };
  const minutesOf = (task: TaskType) => Math.max(1, Math.round(task.mode === 'measured' && data.estimates[task.id]?.n ? data.estimates[task.id]!.meanMin : task.priorMinutes));
  return (
    <>
      <div className="kaji-legend">
        {data.members.map((m, i) => <span key={m.uid}><i className="kaji-dot" style={{ background: memberColor(i) }} /> {m.name}</span>)}
      </div>
      <p className="mut sheet-sub">{t(lang, 'bonusNote').replace('{p}', String(bonus))}</p>
      {days.map(({ day, rows }) => {
        const d = new Date(day + 'T00:00:00Z');
        return (
          <section key={day}>
            <h2 className="group-title">{WD[lang][d.getUTCDay()]} {d.getUTCDate()}</h2>
            <ul className="kaji-list panel">
              {rows.map(({ key, task, item, suggestion }) => {
                const who = suggestion?.uid ?? item?.uid;
                const idx = data.members.findIndex((m) => m.uid === who);
                const taken = item?.pinned ? data.members.find((m) => m.uid === item.uid)?.name : null;
                return (
                  <li key={key} className="kaji-item">
                    <i className="kaji-bar" style={{ background: memberColor(Math.max(0, idx)) }} />
                    <span className="kaji-ic">{task.icon}</span>
                    <span className={item ? 'kaji-main kaji-tap' : 'kaji-main'} {...(item ? { role: 'button', tabIndex: 0, onClick: () => setOpen(item), onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter') setOpen(item); } } : {})}>
                      <b>{taskName(task, lang)}{item ? withNames(item, byId, lang, t(lang, 'withWord')) : ''}</b>
                      <small className="mut">{data.members[idx]?.name}{suggestion ? ` · ${t(lang, suggestion.why)}` : ''}{item ? ` · ${clockLabel(item.start)}` : ''}{taken ? ` · 📌 ${taken}` : ''}</small>
                    </span>
                    <span style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {item && item.uid !== data.me ? <button type="button" className="chip-btn small" onClick={() => { void actions.move(item, data.me, item.start); }}>{t(lang, 'illDo')}</button> : null}
                    {day === today ? <button type="button" className="chip-btn small" onClick={() => { void actions.logDone(task.id, minutesOf(task), {}, { planned: Boolean(item), ...(item?.with ? { with: item.with } : {}) }); }}>{t(lang, 'done')}</button> : null}
                    </span>
                  </li>
                );
              })}
              <li className="kaji-item">
                {adding === day ? (
                  <form style={{ display: 'flex', gap: 8, width: '100%' }} onSubmit={(e) => { e.preventDefault(); add(day); }}>
                    <input autoFocus maxLength={80} value={name} placeholder={t(lang, 'addTaskName')} onChange={(e) => setName(e.target.value)} style={{ flex: 1, minWidth: 0, height: 36 }} />
                    <button type="submit" className="chip-btn small" disabled={!name.trim()}>{t(lang, 'add')}</button>
                  </form>
                ) : <button type="button" className="chip-btn small" onClick={() => setAdding(day)}>+ {t(lang, 'addTask')}</button>}
              </li>
            </ul>
          </section>
        );
      })}
      {open ? <MoveSheet data={data} lang={lang} item={open} onClose={() => setOpen(null)} onPick={(uid, start) => { void actions.move(open, uid, start); setOpen(null); }} /> : null}
    </>
  );
}

function MoveSheet({ data, lang, item, onPick, onClose }: { data: KajiData; lang: Lang; item: PlannedItem; onPick: (uid: string, start: number) => void; onClose: () => void }) {
  const task = data.tasks.find((x) => x.id === item.taskId);
  const slots = candidateSlots({ now: data.now, horizonDays: 7, tasks: data.tasks, members: data.members, estimates: data.estimates, log: data.log, busy: data.busy, existing: data.plan, settings: data.settings, awayUntil: data.away }, item);
  const wd = WD[lang];
  return (
    <Scrim onClose={onClose}>
      <div className="sheet kaji-sheet" role="dialog" aria-label={t(lang, 'moveTitle')} onClick={(e) => e.stopPropagation()}>
        <span className="grab" />
        <div><b className="sheet-title">{task?.icon} {taskName(task, lang, item.taskId)}</b><p className="mut sheet-sub">{t(lang, 'moveTitle')} · {clockLabel(item.start)}</p></div>
        {slots.length === 0 ? <p className="mut">{t(lang, 'noSlots')}</p> : (
          <div className="kaji-pick">
            {slots.map((s) => {
              const d = new Date(dayStart(s.start) + 9 * 3_600_000);
              const idx = data.members.findIndex((m) => m.uid === s.uid);
              return (
                <button key={s.uid + s.start} type="button" className="kaji-pickrow" onClick={() => onPick(s.uid, s.start)}>
                  <i className="kaji-dot" style={{ background: memberColor(idx) }} /><span><b>{wd[d.getUTCDay()]} {d.getUTCDate()}</b> · {clockLabel(s.start)}–{clockLabel(s.end)} · {data.members[idx]?.name}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </Scrim>
  );
}
