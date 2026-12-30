import { useRef, type ReactNode } from 'react';

/** Whether a tap on the grey area may close the sheet: only the grey itself, and only while nothing was entered. */
export const mayClose = (onGrey: boolean, typed: boolean, hold: boolean): boolean => onGrey && !typed && !hold;

/**
 * The grey area behind a sheet. A tap on it closes the sheet, except once something was typed or chosen in it: that tap is often
 * only to put the keyboard away, and the words would be gone. `hold` says the same for what is picked with buttons; `done` when
 * the sheet has nothing left to lose. The sheet's own buttons always close it.
 */
export function Scrim({ onClose, hold = false, done = false, children }: { onClose: () => void; hold?: boolean; done?: boolean; children: ReactNode }) {
  const typed = useRef(false);
  return (
    <div className="scrim" onInput={() => { typed.current = true; }} onClick={(e) => { if (mayClose(e.target === e.currentTarget, typed.current && !done, hold)) onClose(); }}>
      {children}
    </div>
  );
}
