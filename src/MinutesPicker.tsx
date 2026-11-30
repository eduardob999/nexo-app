import { clampMinutes, sliderMax } from './timepick';

/** How long something took: a large number, a slider for the rough value and buttons for the exact one. */
export function MinutesPicker({ value, onChange, unit, label }: { value: number; onChange: (m: number) => void; unit: string; label: string }) {
  const set = (m: number) => onChange(clampMinutes(m));
  const key = (d: number) => <button type="button" className="chip-btn" aria-label={`${d > 0 ? '+' : '−'}${Math.abs(d)} ${unit}`} onClick={() => set(value + d)}>{d > 0 ? `+${d}` : `−${-d}`}</button>;
  return (
    <div className="mins" role="group" aria-label={label}>
      <div className="mins-row">
        {key(-5)}{key(-1)}
        <output aria-live="polite"><b>{value}</b> <small>{unit}</small></output>
        {key(1)}{key(5)}
      </div>
      <input type="range" min={1} max={sliderMax(value)} value={value} aria-label={label} onChange={(e) => set(Number(e.target.value))} />
    </div>
  );
}
