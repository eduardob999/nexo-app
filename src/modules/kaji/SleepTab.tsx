import { storeDraft, storedDraft } from '../../persist';
import { useState } from 'react';
import { TimeField } from '../../TimeField';
import { Face } from '../../SleepFeedback';
import { fmtHours } from '../../sleepmodel';
import { rows, trend, type SharedNight } from './sharedsleep';
import type { KajiData } from './ui';
import { memberColor } from './view';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const label = (night: string) => { const [y, m, d] = night.split('-').map(Number) as [number, number, number]; return `${DAYS[new Date(y, m - 1, d).getDay()]} ${d}/${m}`; };
/** Position on a 20:00 to 12:00 axis, 0 to 1. */
const pos = (hm: string) => { const [h, m] = hm.split(':').map(Number) as [number, number]; return Math.min(1, Math.max(0, (((h * 60 + m) - 20 * 60 + 1440) % 1440) / 960)); };

export interface SleepRecording {
  /** Tonight's or last night's record still waiting for a wake time. */
  open: SharedNight | null;
  onBed: () => void;
  onUp: (night: string) => void;
  /** `exists`: she already has a record for that night, so it is corrected, not added. */
  onSave: (night: string, bed: [number, number], wake: [number, number], rating: number | null, note: string, exists: boolean) => Promise<void>;
}

function lastNightKey(now: number): string {
  const d = new Date(now);
  if (d.getHours() < 12) d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const yesterdayKey = (now: number) => {
  const d = new Date(now - 86_400_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const clockPair = (s: string): [number, number] => [Number(s.slice(0, 2)), Number(s.slice(3, 5))];
const timeOf = (iso: string) => new Date(iso).toTimeString().slice(0, 5);

/**
 * Last night, already filled in (his words, 2026-12-24, nmy0txakb47h: "it's supposed to be the same time as mine but she can add
 * comments and a rating"). Her own record wins, then his times, then a usual night. Everything can be changed before saving.
 */
function LastNight({ night, mine, his, hisName, onSave }: { night: string; mine: SharedNight | undefined; his: SharedNight | undefined; hisName: string; onSave: SleepRecording['onSave'] }) {
  const from = mine ?? his;
  const [bed, setBed] = useState(from ? timeOf(from.bed) : '23:30');
  const [up, setUp] = useState(from?.wake ? timeOf(from.wake) : '07:30');
  const [rating, setRating] = useState<number | null>(mine?.rating ?? null);
  // Kept until it is saved: his times arriving start this form again (its key), and her words must still be there.
  const kept = `kaji-night-${night}`;
  const [note, setNoteState] = useState(() => storedDraft(kept, '') || (mine?.note ?? ''));
  const setNote = (v: string) => { setNoteState(v); storeDraft(kept, v); };
  const [state, setState] = useState<'' | 'saved' | 'failed'>('');
  const edit = <T,>(set: (v: T) => void) => (v: T) => { set(v); setState(''); };
  return (
    <form className="panel kaji-bal kaji-lastnight" aria-label={`Last night, ${label(night)}`}
      onSubmit={(e) => { e.preventDefault(); setState('saved'); onSave(night, clockPair(bed), clockPair(up), rating, note.trim(), !!mine).then(() => storeDraft(kept, ''), () => setState('failed')); }}>
      <div className="kaji-bal-head"><b>Last night, {label(night)}</b><small className="mut">{mine ? 'Saved' : his ? `${hisName}’s times` : 'Not recorded'}</small></div>
      <div className="sleep-edit">
        <TimeField label="Bed" value={bed} onChange={edit(setBed)} />
        <TimeField label="Up" value={up} onChange={edit(setUp)} />
      </div>
      <div className="faces" role="radiogroup" aria-label="How rested">
        {[1, 2, 3, 4, 5].map((v) => (
          <button type="button" key={v} role="radio" aria-checked={rating === v} className={`face ${rating === v ? 'on' : ''}`} onClick={() => edit(setRating)(rating === v ? null : v)}>
            <Face v={v} /><small>{['Awful', 'Poor', 'OK', 'Good', 'Great'][v - 1]}</small>
          </button>
        ))}
      </div>
      <textarea rows={2} aria-label="Comment" placeholder="Comment" value={note} onChange={(e) => edit(setNote)(e.target.value)} />
      <button type="submit" className="copy-main big">{state === 'saved' ? 'Saved' : mine ? 'Save changes' : 'Save'}</button>
      {state === 'failed' ? <p className="kaji-line" role="alert">That was not saved. Try again.</p> : null}
    </form>
  );
}

/**
 * Kaji > Sleep (his words, 2026-12-20, nmxvw24rq6di): every recorded night of both of them side by side, and how the last two weeks
 * compare with the two before. The second person records their nights here (`recording`); his come from the sleep card on his Today.
 */
export function SleepTab({ data, shared, recording }: { data: KajiData; shared: SharedNight[]; recording?: SleepRecording | undefined }) {
  const uids = data.members.map((m) => m.uid);
  const last = lastNightKey(data.now);
  const table = rows(shared, uids);
  const me = data.members.find((m) => m.uid === data.me);
  const yesterday = yesterdayKey(data.now);
  const mineLast = shared.find((s) => s.uid === data.me && s.night === yesterday);
  const other = data.members.find((m) => m.uid !== data.me);
  const hisLast = shared.find((s) => s.uid === other?.uid && s.night === yesterday && s.wake);
  return (
    <>
      {recording ? (
        <div className="panel kaji-bal">
          {recording.open ? (
            <>
              <p className="kaji-line">Good night, {me?.name}. In bed since {new Date(recording.open.bed).toTimeString().slice(0, 5)}.</p>
              <button type="button" className="copy-main big" onClick={() => recording.onUp(recording.open!.night)}>I'm up</button>
            </>
          ) : (
            <>
              <p className="kaji-line mut">Tap when you go to bed and when you get up. Both of you see the nights here.</p>
              <button type="button" className="copy-main big" onClick={recording.onBed}>Go to bed</button>
            </>
          )}
        </div>
      ) : null}
      {recording && !recording.open ? (
        <LastNight key={`${yesterday}-${mineLast?.at ?? ''}-${hisLast?.bed ?? ''}-${hisLast?.wake ?? ''}`} night={yesterday}
          mine={mineLast} his={hisLast} hisName={other?.name ?? ''} onSave={recording.onSave} />
      ) : null}

      <h2 className="group-title">Last 14 nights</h2>
      <div className="panel kaji-bal kaji-sleep-cols">
        {data.members.map((m, i) => {
          const tr = trend(shared, m.uid, last);
          const diff = tr.hours !== null && tr.hoursBefore !== null ? tr.hours - tr.hoursBefore : null;
          return (
            <div key={m.uid}>
              <b><i className="kaji-dot" style={{ background: memberColor(i) }} /> {m.name}</b>
              {tr.nights ? (
                <>
                  <span className="kaji-pct">{tr.hours !== null ? fmtHours(tr.hours) : '–'}</span>
                  <small className="mut">{diff !== null && Math.abs(diff) >= 0.1 ? `${diff > 0 ? '+' : '−'}${fmtHours(Math.abs(diff))} on the 14 before` : tr.hoursBefore !== null ? 'same as the 14 before' : 'a night on average'}</small>
                  <small className="mut">Bed {tr.bed ?? '–'}{tr.bedBefore ? ` (was ${tr.bedBefore})` : ''} · up {tr.wake ?? '–'}</small>
                  <small className="mut">{tr.nights} of 14 nights recorded</small>
                </>
              ) : <small className="mut">No nights recorded yet.</small>}
            </div>
          );
        })}
      </div>

      <h2 className="group-title">Every night</h2>
      {table.length === 0 ? <p className="empty">No nights yet.</p> : (
        <div className="panel kaji-sleep-table" role="table" aria-label="Every recorded night, both of you">
          <div className="kaji-sleep-row head" role="row"><span role="columnheader">Night</span>{data.members.map((m, i) => <span role="columnheader" key={m.uid}><i className="kaji-dot" style={{ background: memberColor(i) }} /> {m.name}</span>)}</div>
          {table.map((r) => (
            <div className="kaji-sleep-row" role="row" key={r.night}>
              <span role="cell" className="mut">{label(r.night)}</span>
              {data.members.map((m, i) => {
                const c = r.cells[m.uid];
                return (
                  <span role="cell" key={m.uid} title={c ? `${c.bed} to ${c.wake ?? '?'}` : 'not recorded'}>
                    {c ? (
                      <>
                        <small>{c.bed}–{c.wake ?? '?'}{c.hours !== null ? ` · ${fmtHours(c.hours)}` : ''}</small>
                        {c.wake && c.hours === null ? <small className="mut">times look wrong</small> : null}
                        {c.rating || c.note ? <small className="kaji-sleep-note">{c.rating ? <Face v={c.rating} size={16} /> : null} {c.note}</small> : null}
                        {c.wake && c.hours === null ? null : <i className="kaji-sleep-track"><i style={{ left: `${pos(c.bed) * 100}%`, width: `${Math.min(100 - pos(c.bed) * 100, Math.max(2, ((c.wake ? pos(c.wake) : pos(c.bed) + 0.04) - pos(c.bed)) * 100))}%`, background: memberColor(i) }} /></i>}
                      </>
                    ) : <small className="mut">–</small>}
                  </span>
                );
              })}
            </div>
          ))}
        </div>
      )}
      <p className="mut kaji-line kaji-stat-about">Bars run from 20:00 to 12:00.</p>
    </>
  );
}
