import { useState, type SyntheticEvent } from 'react';

/** Props for a `<details>` that stays the way he last left it, on this phone. */
export function useFold(key: string, start = false): { open: boolean; onToggle: (e: SyntheticEvent<HTMLDetailsElement>) => void } {
  const k = `nexo.fold.${key}`;
  const [open, setOpen] = useState(() => { try { return (localStorage.getItem(k) ?? (start ? '1' : '0')) === '1'; } catch { return start; } });
  return {
    open,
    onToggle: (e) => {
      if (e.target !== e.currentTarget) return; // a fold inside this one
      const now = e.currentTarget.open;
      setOpen(now);
      try { localStorage.setItem(k, now ? '1' : '0'); } catch { /* private mode */ }
    },
  };
}
