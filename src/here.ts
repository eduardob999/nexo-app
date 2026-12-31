/** Whether he is at this screen now. A card left open on the PC overnight is not a card he has read. */
const HERE_MS = 60_000;
const SIGNS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'hashchange', 'focus'] as const;
let last = Date.now();
let waiting: (() => void)[] = [];

const showing = () => document.visibilityState === 'visible';
function sign(): void {
  if (!showing()) return;
  last = Date.now();
  if (waiting.length) { const run = waiting; waiting = []; run.forEach((f) => f()); }
}
let on = false;
function listen(): void {
  if (on) return;
  on = true;
  SIGNS.forEach((s) => window.addEventListener(s, sign, { passive: true, capture: true }));
  document.addEventListener('visibilitychange', sign);
}

/** Runs `f` now if he is here, else at the next sign of him. The returned function takes it back. */
export function whenHere(f: () => void): () => void {
  listen();
  if (showing() && Date.now() - last < HERE_MS) { f(); return () => {}; }
  const mine = () => f();
  waiting.push(mine);
  return () => { waiting = waiting.filter((x) => x !== mine); };
}
