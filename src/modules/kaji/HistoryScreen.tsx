import { useState } from 'react';
import { ConfirmButton } from '../../ConfirmButton';
import { activityDays } from './history';
import { t } from './i18n';
import type { Lang } from './model';
import { customTask } from './quicklog';
import { clockLabel, dayKey } from './time';
import { removeDone } from './remove';
import type { KajiActions, KajiData } from './ui';
import { memberColor, taskName } from './view';

/** Everything either person did in the last two weeks. A person can remove their own finished entry, for a chore logged twice. */
export function HistoryScreen({ data, actions, lang }: { data: KajiData; actions: KajiActions; lang: Lang }) {
  const [who, setWho] = useState('');
  const byId = new Map(data.tasks.map((x) => [x.id, x]));
  const days = activityDays(data.log, data.now, 14, who || undefined);
  const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const title = (day: string) => {
    if (day === dayKey(data.now)) return 'Today';
    if (day === dayKey(data.now - 86_400_000)) return 'Yesterday';
    const d = new Date(`${day}T00:00:00Z`);
    return `${WD[d.getUTCDay()]} ${d.getUTCDate()}/${d.getUTCMonth() + 1}`;
  };
  return (
    <>
      <div className="kaji-chips">
        {[{ uid: '', name: 'Both' }, ...data.members].map((m) => <button type="button" key={m.uid} className="chip-btn" aria-pressed={who === m.uid} onClick={() => setWho(m.uid)}>{m.name}</button>)}
      </div>
      {days.length === 0 ? <div className="panel kaji-empty"><b>Nothing logged in the last two weeks.</b></div> : null}
      {days.map(({ day, events }) => (
        <section key={day}>
          <h2 className="group-title">{title(day)}</h2>
          <ul className="kaji-list panel">
            {events.map((e) => {
              const task = byId.get(e.taskId) ?? (e.custom ? customTask(e.custom) : undefined);
              const name = data.members.find((m) => m.uid === e.uid)?.name ?? '?';
              const what = e.kind === 'done' ? `${e.minutes} ${t(lang, 'minutes')}` : e.kind === 'rescheduled' ? t(lang, 'movedTo') + (e.newStart ? ` ${title(dayKey(e.newStart))} ${clockLabel(e.newStart)}` : '') : t(lang, 'dismissed');
              return (
                <li key={e.id} className={`kaji-item${e.kind === 'done' ? '' : ' kaji-dim'}`}>
                  <span className="kaji-ic">{task?.icon ?? '•'}</span>
                  <span className="kaji-main"><b>{taskName(task, lang, e.taskId)}</b><small className="mut">{name} · {clockLabel(e.at)} · {what}{e.note ? ` · ${e.note.slice(0, 60)}` : ''}</small></span>
                  <span className="kaji-end">
                    <i className="kaji-dot" style={{ background: memberColor(data.members.findIndex((m) => m.uid === e.uid)) }} />
                    {e.uid === data.me && e.kind === 'done' ? <ConfirmButton label={t(lang, 'remove')} ariaLabel={`${t(lang, 'remove')} ${taskName(task, lang, e.taskId)}`} onConfirm={() => removeDone(actions, lang, e, taskName(task, lang, e.taskId))} /> : null}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </>
  );
}
