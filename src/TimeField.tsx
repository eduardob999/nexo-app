import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { joinTime, shiftTime, splitTime } from './timepick';

const ROW = 44;

/** One column of the picker: flick it, tap a number, or use the arrow keys. */
function Wheel({ label, count, value, onChange }: { label: string; count: number; value: number; onChange: (v: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  // The last value that came from scrolling, so a render that lags behind a fast flick does not pull the column back.
  const scrolled = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (scrolled.current === value) return;
    scrolled.current = null;
    if (ref.current) ref.current.scrollTop = value * ROW;
  }, [value]);
  const step = (d: number) => onChange((value + d + count) % count);
  return (
    <div className="wheel" ref={ref} role="spinbutton" tabIndex={0} aria-label={label} aria-valuemin={0} aria-valuemax={count - 1} aria-valuenow={value}
      onScroll={(e) => { const v = Math.max(0, Math.min(count - 1, Math.round(e.currentTarget.scrollTop / ROW))); if (v !== value) { scrolled.current = v; onChange(v); } }}
      onKeyDown={(e) => { const d = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0; if (d) { e.preventDefault(); step(d); } }}>
      {Array.from({ length: count }, (_, i) => (
        <button type="button" key={i} tabIndex={-1} aria-hidden="true" className={i === value ? 'on' : ''} onClick={() => onChange(i)}>{String(i).padStart(2, '0')}</button>
      ))}
    </div>
  );
}

interface Props {
  /** "HH:MM", or '' when there is no time yet. */
  value: string;
  label: string;
  onChange: (v: string) => void;
  /** Hide the label above the button when the row around it already says what it is. */
  bare?: boolean;
  /** Offer a button that picks the current time, with this text. */
  nowLabel?: string;
  /** Offer a button that removes the time, with this text. */
  clearLabel?: string;
  cancelLabel?: string;
}

const nowTime = () => { const d = new Date(); return joinTime(d.getHours(), d.getMinutes()); };

/** A time shown as a large button. Tapping it opens hour and minute wheels; nothing changes until OK. */
export function TimeField({ value, label, onChange, bare, nowLabel, clearLabel, cancelLabel = 'Cancel' }: Props) {
  const [draft, setDraft] = useState<string | null>(null);
  const open = draft !== null;
  // Inside a modal <dialog> (src/ui/Sheet.tsx) everything outside the dialog is inert and drawn beneath it, so the
  // picker goes into that dialog; elsewhere into the body as before.
  const btn = useRef<HTMLButtonElement>(null);
  const host = (): Element => btn.current?.closest('dialog') ?? document.body;
  useEffect(() => {
    if (!open) return undefined;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setDraft(null); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [open]);
  const [h, m] = splitTime(draft ?? '');
  const done = (v: string) => { setDraft(null); if (v !== value) onChange(v); };
  return (
    <span className="time-pick">
      {bare ? null : <small>{label}</small>}
      <button ref={btn} type="button" className={`time-field ${value ? '' : 'unset'}`} aria-label={`${label} ${value}`.trim()} aria-haspopup="dialog" onClick={() => setDraft(value || nowTime())}>{value || '--:--'}</button>
      {open ? createPortal(
        // Clicks in a portal still bubble through React to the sheet underneath, which would close it.
        <div className="scrim time-scrim" onClick={(e) => { e.stopPropagation(); setDraft(null); }}>
          <div className="sheet time-sheet" role="dialog" aria-label={label} onClick={(e) => e.stopPropagation()}>
            <span className="grab" />
            <b className="sheet-title">{label}</b>
            <div className="wheels">
              <Wheel label={`${label}: hour`} count={24} value={h} onChange={(v) => setDraft(joinTime(v, m))} />
              <i aria-hidden="true">:</i>
              <Wheel label={`${label}: minute`} count={60} value={m} onChange={(v) => setDraft(joinTime(h, v))} />
            </div>
            <div className="time-steps">
              {[-15, -5, 5, 15].map((d) => <button type="button" key={d} className="chip-btn small" onClick={() => setDraft(shiftTime(draft, d))}>{d > 0 ? `+${d}` : `−${-d}`}</button>)}
              {nowLabel ? <button type="button" className="chip-btn small" onClick={() => setDraft(nowTime())}>{nowLabel}</button> : null}
            </div>
            <div className="sheet-foot">
              <button type="button" className="chip-btn" onClick={() => setDraft(null)}>{cancelLabel}</button>
              {clearLabel && value ? <button type="button" className="chip-btn" onClick={() => done('')}>{clearLabel}</button> : null}
              <button type="button" className="send-wide" onClick={() => done(draft)}>OK</button>
            </div>
          </div>
        </div>, host()) : null}
    </span>
  );
}
