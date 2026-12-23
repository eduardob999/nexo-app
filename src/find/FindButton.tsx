/** Ask the app to open the search. The app listens once, so a screen needs no extra prop to offer it. */
export const FIND_EVENT = 'nexo:find';
export function openFind(): void { window.dispatchEvent(new Event(FIND_EVENT)); }

export function FindButton() {
  return (
    <button type="button" className="find-btn" aria-label="Search everything" title="Search everything ( / )" onClick={openFind}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></svg>
    </button>
  );
}
