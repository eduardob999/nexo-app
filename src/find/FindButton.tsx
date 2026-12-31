/** Ask the app to open the search. The app listens once, so a screen needs no extra prop to offer it. */
export const FIND_EVENT = 'nexo:find';
export function openFind(): void { window.dispatchEvent(new Event(FIND_EVENT)); }


/** The same search, opened on what the Shelf holds: finished cards, saved links and closed threads. */
export function openFindOnShelf(): void { window.dispatchEvent(new CustomEvent(FIND_EVENT, { detail: 'shelf' })); }
export const onShelf = (e: Event): boolean => (e as CustomEvent).detail === 'shelf';

const Lens = ({ size }: { size: number }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></svg>;

/** The search box at the top of Browse. It is a button: the field itself is on the sheet it opens, above the keyboard. */
export function FindBox() {
  return <button type="button" className="find-box" aria-label="Search everything" aria-haspopup="dialog" onClick={openFind}><Lens size={20} /><span>Search everything</span><kbd aria-hidden="true">/</kbd></button>;
}

export function FindButton({ shelf = false }: { shelf?: boolean }) {
  return (
    <button type="button" className="find-btn" aria-label={shelf ? 'Search the Shelf' : 'Search everything'} title={shelf ? 'Search the Shelf' : 'Search everything ( / )'} onClick={shelf ? openFindOnShelf : openFind}>
      <Lens size={22} />
    </button>
  );
}
