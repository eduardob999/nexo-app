import { useEffect, useRef, useState } from 'react';

/** How long the second tap stays valid. */
export const CONFIRM_MS = 4000;
/** Two taps closer than this are one double tap, and that asks once like any other. */
export const DOUBLE_TAP_MS = 400;

/**
 * A button that asks once. The first tap changes its words to "Tap again"; a second tap inside four
 * seconds does the thing, and after that it goes back to asking. Used wherever a tap would remove something.
 */
export function ConfirmButton({ label, armedLabel = 'Tap again', onConfirm, className = 'chip-btn small', ariaLabel }: {
  label: string; armedLabel?: string; onConfirm: () => void; className?: string; ariaLabel?: string;
}) {
  const [armed, setArmed] = useState(false);
  const since = useRef(0);
  useEffect(() => {
    if (!armed) return undefined;
    const t = window.setTimeout(() => setArmed(false), CONFIRM_MS);
    return () => window.clearTimeout(t);
  }, [armed]);
  return (
    <button type="button" className={`${className}${armed ? ' danger' : ''}`} aria-label={armed ? `${armedLabel}: ${ariaLabel ?? label}` : (ariaLabel ?? label)}
      onClick={() => {
        if (!armed) { since.current = Date.now(); setArmed(true); return; }
        if (Date.now() - since.current < DOUBLE_TAP_MS) return;
        setArmed(false);
        onConfirm();
      }}>
      {armed ? armedLabel : label}
    </button>
  );
}

/** Runs what a tap asks for, once per double tap: where a list closes up or a button changes meaning, the second half would act on what slid under the finger. */
export function useOneTap(): (act: () => void) => void {
  const last = useRef(0);
  return (act) => { if (Date.now() - last.current < DOUBLE_TAP_MS) return; last.current = Date.now(); act(); };
}
