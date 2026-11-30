/** Clock arithmetic for the time picker. */
export function splitTime(v: string): [number, number] {
  const m = /^(\d{1,2}):(\d{2})/.exec(v);
  return m ? [Math.min(23, Number(m[1])), Math.min(59, Number(m[2]))] : [0, 0];
}

export function joinTime(h: number, m: number): string {
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Move a time by some minutes, going round midnight. */
export function shiftTime(v: string, minutes: number): string {
  const [h, m] = splitTime(v);
  const t = ((h * 60 + m + minutes) % 1440 + 1440) % 1440;
  return joinTime(Math.floor(t / 60), t % 60);
}

export const MAX_DURATION = 1440;
export const clampMinutes = (m: number) => Math.max(1, Math.min(MAX_DURATION, Math.round(m)));
/** The slider runs to two hours, and further when the value is already longer. */
export const sliderMax = (m: number) => Math.max(120, Math.ceil(m / 60) * 60);
