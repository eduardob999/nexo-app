/** What a swiped row uncovers on each side. Decoration only: the same two actions are buttons on the row and in the card. */
export function SwipeHints({ right = 'Done', left = 'Later' }: { right?: string; left?: string }) {
  return (
    <>
      <span className="swipe-side swipe-done" aria-hidden="true">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>{right}
      </span>
      <span className="swipe-side swipe-later" aria-hidden="true">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></svg>{left}
      </span>
    </>
  );
}
