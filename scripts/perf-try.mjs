/**
 * What the app costs with invented cards the size of the real board: reads per screen, frames drawn while Today is idle,
 * rows drawn again, and how long the usual moves take on a processor four times slower. Build and numbers, no pass or fail.
 *
 *   MOVES=1 for the last part alone
 *   node scripts/perf-try.mjs [builtDir]     a build made by harness/build.mjs with `profile`, to compare with an older one
 */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { browser, build, serve } from './harness/build.mjs';

let dir = process.argv[2];
if (!dir) { dir = mkdtempSync(join(tmpdir(), 'perf-try-')); await build(dir, 'perf'); }
const b = await browser();
const site = await serve(dir);
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** Counts component renders and long tasks. */
const init = () => {
  window.__lt = []; new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__lt.push(e.duration | 0))).observe({ type: 'longtask', buffered: true });
  window.__c = { commits: 0, rows: 0, all: 0 };
  const walk = (f) => { while (f) { const alt = f.alternate; const did = [0, 1, 11, 14, 15].includes(f.tag) && (!alt || (f.flags & 1) !== 0); if (did) { window.__c.all += 1; if (f.child?.type === 'li' && f.child.memoizedProps?.['data-card']) window.__c.rows += 1; } if (f.child && (!alt || f.child !== alt.child)) walk(f.child); f = f.sibling; } };
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = { supportsFiber: true, renderers: new Map(), inject: () => 1, onCommitFiberUnmount() {}, onPostCommitFiberRoot() {}, onCommitFiberRoot(_i, root) { window.__c.commits += 1; try { walk(root.current); } catch { /* another React */ } } };
};
const open = async (w, h, extra = {}) => { const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: w < 800, hasTouch: w < 800, ...extra }); const p = await c.newPage(); p.on('pageerror', (e) => console.log('ERROR', String(e).slice(0, 200))); await p.addInitScript(init); await p.goto(site.url); await p.waitForSelector('.rows li'); return { c, p, cdp: await c.newCDPSession(p) }; };
const reset = (p) => p.evaluate(() => { window.__c = { commits: 0, rows: 0, all: 0 }; window.__lt = []; window.__fs.length = 0; });
const seen = (p) => p.evaluate(() => `${window.__c.commits} commits, ${window.__c.rows} rows drawn, longest task ${Math.max(0, ...window.__lt)} ms`);

if (!process.env.MOVES) { // reads: a listener on a question asked before is charged for changes only, a new question in full
  const { c, p } = await open(390, 844);
  await wait(1500);
  console.log('reads at the start', await p.evaluate(() => { const m = {}; for (const x of window.__fs) if (x.op === 'attach' || x.op === 'get') { const k = x.path.replace(/users\/u1\//, '').replace(/cards\/[^/]+\//, 'cards/*/'); m[k] = (m[k] ?? 0) + x.n; } return JSON.stringify(m); }));
  await p.evaluate(() => { for (let i = 0; i < 215; i++) window.__store.set(`households/h1/log/l${i}`, { id: `l${i}`, taskId: 't', uid: 'u1', at: Date.now() - i * 36e5, min: 5, by: 'u1' }); });
  for (const h of ['#/kaji', '#/', '#/kaji', '#/', '#/card/c0', '#/', '#/shelf', '#/', '#/shelf', '#/drafts', '#/', '#/drafts']) {
    await p.evaluate((h) => { window.__fs.length = 0; location.hash = h; }, h); await wait(500);
    console.log('reads', h, await p.evaluate(() => { const f = window.__fs.filter((x) => (x.op === 'attach' || x.op === 'get') && !x.again); return `${f.reduce((t, x) => t + x.n, 0)} (${f.filter((x) => x.n > 3).map((x) => `${x.path.replace('users/u1/', '')} ${x.n}`).join(', ')})`; }));
  }
  await p.evaluate(() => { location.hash = '#/'; }); await p.reload(); await p.waitForSelector('.rows li'); await wait(1500);
  console.log('entries asked again after a reload', await p.evaluate(() => window.__fs.filter((x) => x.op === 'get' && x.path.endsWith('/entries')).length));
  await c.close();
}
if (!process.env.MOVES) { // frames while nothing happens
  const { c, p } = await open(390, 844); await wait(15_000);
  await b.startTracing(p, { categories: ['cc', 'viz', 'disabled-by-default-devtools.timeline.frame', 'devtools.timeline'] }); await wait(4000);
  const t = JSON.parse((await b.stopTracing()).toString());
  console.log('idle Today, frames drawn in 4 s', t.traceEvents.filter((e) => e.name === 'DrawFrame').length);
  await c.close();
}
{ // moves, with the sky still: drawn in software here, it hides everything else
  const { c, p, cdp } = await open(390, 844, { reducedMotion: 'reduce' }); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 }); await wait(3000);
  await reset(p); await wait(process.env.MOVES ? 1000 : 16_000); console.log('idle', await seen(p));
  await reset(p); await p.evaluate(() => window.__touch('users/u1/meta/sync', { lastCycleAt: new Date().toISOString() })); await wait(500); console.log('sync heartbeat', await seen(p));
  await reset(p); await p.evaluate(() => window.__touch('users/u1/cards/c40', { prio: 'high' })); await wait(500); console.log('one card changes', await seen(p));
  const mid = (a) => a.sort((x, y) => x - y)[a.length >> 1];
  const to = []; const back = []; let said = '';
  for (const id of ['c0', 'c4', 'c8', 'c12', 'c16']) {
    to.push(await p.evaluate(async (id) => { const t = performance.now(); location.hash = `#/card/${id}`; while (!document.querySelector('#reply')) await new Promise(requestAnimationFrame); return performance.now() - t | 0; }, id)); await wait(700); await reset(p);
    back.push(await p.evaluate(async () => { const t = performance.now(); history.back(); while (!document.querySelector('.rows li')) await new Promise(requestAnimationFrame); return performance.now() - t | 0; })); await wait(700); said = await seen(p);
  }
  console.log('open a card, ms', to.join(' '), 'middle', mid([...to]), '| back to Today, ms', back.join(' '), 'middle', mid([...back]), `(${said})`);
  await reset(p);
  const add = await p.evaluate(async () => { const t = performance.now(); [...document.querySelectorAll('button.fab')].pop().click(); while (!document.querySelector('#add-text')) await new Promise(requestAnimationFrame); return performance.now() - t | 0; }); await wait(500);
  console.log('open Add', add, 'ms', await seen(p));
  await c.close();
}
await b.close(); site.close();
