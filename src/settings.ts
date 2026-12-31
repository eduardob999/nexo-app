export interface Settings {
  theme: 'auto' | 'light' | 'dark';
  compact: boolean;
  start: 'today' | 'upcoming';
  /** The live background: off, a faint sky, or the full one. */
  sky: 'off' | 'subtle' | 'full';
  /** Study minutes per day, the default for the plan Nexo sends to Kanjiba and JLPT (CONTRACT 10.5). */
  study: number;
  /** At a computer: cards open in the place of the list, or beside it. */
  desk: 'one' | 'two';
}

/** The choices for the default study minutes per day. */
export const STUDY_PER_DAY = [10, 20, 30, 45, 60] as const;

const KEY = 'nexo-settings';
const DEFAULTS: Settings = { theme: 'auto', compact: false, start: 'today', sky: 'subtle', study: 30, desk: 'one' };

/** Per-device display preferences only. Storage can be blocked or empty, so every access is guarded. */
export function loadSettings(): Settings {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULTS };
    const p = JSON.parse(raw) as Partial<Settings>;
    return {
      theme: p.theme === 'light' || p.theme === 'dark' ? p.theme : 'auto',
      compact: p.compact === true,
      start: p.start === 'upcoming' ? 'upcoming' : 'today',
      sky: p.sky === 'off' || p.sky === 'full' ? p.sky : 'subtle',
      study: typeof p.study === 'number' && p.study >= 5 && p.study <= 240 ? Math.round(p.study) : 30,
      desk: p.desk === 'two' ? 'two' : 'one',
    };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(s: Settings): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // Private mode or blocked storage: the setting simply does not persist.
  }
}

export function applySettings(s: Settings): void {
  const root = document.documentElement;
  if (s.theme === 'auto') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', s.theme);
  root.setAttribute('data-density', s.compact ? 'compact' : 'comfortable');
}
