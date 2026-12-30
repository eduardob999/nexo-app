/**
 * Tries the service worker in a real browser: first visit, updates, updates cut off half way, a slow server, a deploy while
 * the app is open, a rollback, sharing and notifications. Run after any change to public/service-worker.js or src/pwa/.
 *
 *   node scripts/sw-try.mjs
 *
 * After every step the saved copy is checked as one set: every file of the version is there and holds what its manifest says.
 * OLD is the worker that was live before saved pages were opened first (31 Dec 2026), for phones that still carry it.
 */
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { browser, build, ROOT, serve } from './harness/build.mjs';

const OLD = process.env.OLD_WORKER ?? 'f0d9ff3';
const tmp = mkdtempSync(join(tmpdir(), 'sw-try-'));
const at = (v) => join(tmp, v);
const MANIFEST = /const BUILD_MANIFEST = (\{.*?\});/;
const manifestOf = (v) => JSON.parse(readFileSync(join(at(v), 'service-worker.js'), 'utf8').match(MANIFEST)[1]);

const started = Date.now();
await Promise.all(['v1', 'v2', 'v3'].map((v) => build(at(v), v)));
// The same app as v1 behind the worker that was live before.
const oldSource = execFileSync('git', ['show', `${OLD}:public/service-worker.js`], { cwd: ROOT, encoding: 'utf8' });
for (const [to, from] of [['old1', 'v1'], ['old3', 'v3']]) {
  cpSync(at(from), at(to), { recursive: true });
  const m = manifestOf(from);
  m.version = `${to}${m.version}`.slice(0, 12);
  m.hashes = Object.fromEntries(Object.entries(m.hashes).filter(([p]) => !p.startsWith('assets/')));
  writeFileSync(join(at(to), 'service-worker.js'), oldSource.replace(/const BUILD_MANIFEST = .*?; \/\/ __BUILD_MANIFEST__/, `const BUILD_MANIFEST = ${JSON.stringify(m)};`));
}
console.log(`built in ${Date.now() - started} ms`);

const b = await browser();
let bad = 0;
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** Runs in the page: which version is on screen, and whether the saved copy of the active worker is whole. */
const look = async (manifests) => {
  const src = document.querySelector('script[type=module]')?.getAttribute('src')?.replace('./', '') ?? '';
  const r = await navigator.serviceWorker.getRegistration();
  const names = (await caches.keys()).filter((n) => n.startsWith('nexo-shell-'));
  const out = { shown: (window.__nexoDiag ?? 'blank').split(' ')[0], rows: document.querySelectorAll('.rows li').length, src, waiting: !!r?.waiting, installing: !!r?.installing, controlled: !!navigator.serviceWorker.controller, caches: names.length, broken: [] };
  for (const [v, m] of Object.entries(manifests)) {
    const name = `nexo-shell-${m.version}`;
    if (!names.includes(name)) continue;
    const c = await caches.open(name);
    if (await c.match(new URL('__unfinished', location.href).href)) continue;
    for (const p of m.precache) {
      const hit = await c.match(new URL(p, location.href).href);
      if (!hit) { out.broken.push(`${v}: no ${p}`); continue; }
      const h = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await hit.arrayBuffer())).slice(0, 5), (x) => x.toString(16).padStart(2, '0')).join('');
      if (m.hashes[p] && h !== m.hashes[p]) out.broken.push(`${v}: ${p} holds something else`);
    }
  }
  return out;
};
const all = Object.fromEntries(['v1', 'v2', 'v3'].map((v) => [v, manifestOf(v)]));

async function scenario(name, first, run) {
  const site = await serve(at(first));
  const c = await b.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' }); // the sky drawn in software takes the whole machine
  const p = await c.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(String(e).slice(0, 160)));
  const fails = [];
  const ok = (what, yes, more = '') => { if (!yes) fails.push(`${what} ${more}`); };
  const settle = async (v, ms = 9000) => { // until version v is on screen with its cards
    const end = Date.now() + ms;
    for (;;) {
      const s = await p.evaluate(look, all).catch(() => null);
      if (s && s.shown === v && s.rows > 0) return s;
      if (Date.now() > end) return s ?? { shown: 'nothing', broken: [] };
      await wait(100);
    }
  };
  const shows = async (what, v, o = {}) => {
    const s = await settle(v);
    ok(what, s.shown === v && s.rows > 0, JSON.stringify(s));
    ok(`${what}: one consistent set`, s.broken.length === 0, s.broken.slice(0, 3).join('; '));
    for (const [k, want] of Object.entries(o)) ok(`${what}: ${k}`, s[k] === want, `is ${s[k]}`);
    return s;
  };
  const until = async (what, fn, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await p.evaluate(fn).catch(() => false)) return true; await wait(100); } ok(what, false, 'timed out'); return false; };
  const saved = () => until('installed', () => navigator.serviceWorker.getRegistration().then((r) => !!r?.active && r.active.state === 'activated' && !!navigator.serviceWorker.controller));
  const offline = async (v) => {
    await c.setOffline(true); site.drop();
    await p.reload().catch(() => {}); await shows('offline', v);
    await p.reload().catch(() => {}); await shows('offline again', v);
    await c.setOffline(false);
  };
  /** As if the app had been open for a while, so an update is offered and not applied by itself. */
  const longOpen = () => p.evaluate(() => { const t = performance.now.bind(performance); performance.now = () => t() + 60_000; });
  const cameBack = () => p.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); });
  const t = Date.now();
  try { await run({ site, c, p, ok, shows, settle, until, saved, offline, longOpen, cameBack }); } catch (e) { fails.push(String(e).slice(0, 400)); }
  ok('no errors on the page', errors.length === 0, errors.join(' | '));
  await c.close(); site.close();
  console.log(`${fails.length ? 'FAIL' : 'ok  '} ${name} (${((Date.now() - t) / 1000).toFixed(1)} s)${fails.map((f) => `\n       ${f}`).join('')}`);
  bad += fails.length ? 1 : 0;
}
const open = async (x) => { await x.p.goto(x.site.url); await x.saved(); };
const script = (v) => `/${readFileSync(join(at(v), 'index.html'), 'utf8').match(/src="\.\/(assets\/[^"]+)"/)[1]}`;

const jobs = [
  ['first visit, then offline', 'v2', async (x) => { await open(x); await x.shows('first visit', 'v2', { controlled: true }); await x.offline('v2'); }],

  ['first visit cut off, then completed', 'v2', async (x) => {
    x.site.fail = (u) => /woff2$/.test(u);
    await x.p.goto(x.site.url); await wait(1500);
    x.ok('nothing half installed', !(await x.p.evaluate(() => navigator.serviceWorker.controller)));
    x.site.fail = () => false; x.site.hits.length = 0;
    await x.cameBack(); await x.saved();
    x.ok('only the rest was downloaded', x.site.hits.length < 20, `${x.site.hits.length} requests`);
    await x.offline('v2');
  }],

  ['update from the worker live before, by itself on opening', 'old1', async (x) => {
    await open(x); await x.p.reload(); await x.shows('before', 'v1');
    x.site.dir = at('v2');
    await x.p.reload(); await x.shows('after', 'v2'); await wait(1500);
    await x.shows('settled', 'v2', { waiting: false, controlled: true });
    await x.offline('v2');
  }],

  ['update from the worker live before, cut off, then completed', 'old1', async (x) => {
    await open(x); await x.p.reload(); await x.shows('before', 'v1');
    x.site.dir = at('v2'); x.site.fail = (u) => /latin-.*woff2$/.test(u) || u.endsWith('192.png');
    await x.p.reload(); await wait(2000);
    x.ok('not offered', !(await x.p.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.waiting))));
    x.site.fail = () => false;
    await x.p.reload(); await wait(1500); await x.shows('completed', 'v2', { waiting: false }); await x.offline('v2');
  }],

  ['new version found soon after opening', 'v1', async (x) => {
    await open(x); x.site.dir = at('v2');
    const t = Date.now(); await x.p.reload(); const s = await x.settle('v2', 5000);
    x.ok('within 5 s', s.shown === 'v2', JSON.stringify(s)); console.log(`       the new version was on screen after ${Date.now() - t} ms`);
    await x.offline('v2');
  }],

  ['A: the page arrives and nothing after it', 'v1', async (x) => {
    await open(x); x.site.dir = at('v2'); x.site.fail = (u) => u !== '/' && u !== '/index.html' && u !== '/service-worker.js';
    await x.p.reload(); await x.shows('still the old one', 'v1'); await wait(1000);
    await x.shows('nothing offered', 'v1', { waiting: false });
    await x.offline('v1');
    x.site.fail = () => false; await x.p.reload(); await x.shows('back online', 'v2'); await x.offline('v2');
  }],

  ['B: one file fails while the update downloads', 'v1', async (x) => {
    await open(x); await x.p.reload(); await x.shows('before', 'v1'); await x.longOpen();
    x.site.dir = at('v2'); const entry = script('v2'); x.site.fail = (u) => u === entry;
    await x.cameBack(); await wait(1500);
    await x.shows('not offered', 'v1', { waiting: false }); await x.offline('v1');
    x.site.fail = () => false; x.site.hits.length = 0; await x.p.reload(); await x.shows('next try', 'v2');
    await x.offline('v2');
  }],

  ['page of another version on the server is refused', 'v1', async (x) => {
    await open(x); x.site.dir = at('v3'); x.site.swap = { '/index.html': join(at('v2'), 'index.html') };
    await x.p.reload(); await wait(1500); await x.shows('still the old one', 'v1', { waiting: false });
    x.site.swap = {}; await x.p.reload(); await x.shows('then the new one', 'v3'); await x.offline('v3');
  }],

  ['slow server', 'v2', async (x) => {
    await open(x); x.site.delay = 20_000;
    for (const u of ['?x=1', 'index.html', '?add=1']) {
      await x.p.goto('about:blank'); const t = Date.now();
      await x.p.goto(x.site.url + u, { waitUntil: 'commit' }); await x.p.waitForSelector('.rows li');
      x.ok(`opens at once (${u})`, Date.now() - t < 1500, `${Date.now() - t} ms`);
    }
    x.site.delay = 0;
  }],

  ['deploy while the app is open, then Update', 'v1', async (x) => {
    await open(x); await x.p.reload(); await x.shows('before', 'v1'); await x.longOpen();
    x.site.dir = at('v2');   // the files of v1 are gone from the server
    for (const [h, sel] of [['#/drafts', 'h1'], ['#/browse', 'h1'], ['#/kaji', 'main'], ['#/', '.rows li']]) { await x.p.evaluate((h) => { location.hash = h; }, h); await x.p.waitForSelector(sel, { timeout: 4000 }); }
    await x.shows('still whole', 'v1');
    await x.cameBack(); await x.p.waitForSelector('.update-bar', { timeout: 6000 });
    await x.shows('waits for him', 'v1', { waiting: true });
    await x.p.click('.update-bar button'); await x.shows('after Update', 'v2', { waiting: false }); await x.offline('v2');
    // Two versions back stay for a page that is still open; the half-filled ones do not.
    await x.p.reload(); x.site.dir = at('v3'); await x.p.reload(); await x.shows('next', 'v3', { caches: 3 });
  }],

  ['a second window during an update', 'v1', async (x) => {
    await open(x); await x.p.reload(); await x.shows('before', 'v1'); await x.longOpen();
    const q = await x.c.newPage(); await q.goto(x.site.url + '#/drafts'); await q.waitForSelector('h1'); await q.evaluate(() => { const t = performance.now.bind(performance); performance.now = () => t() + 60_000; });
    x.site.dir = at('v2'); await x.cameBack(); await x.p.waitForSelector('.update-bar'); await x.p.click('.update-bar button');
    await x.shows('first window', 'v2'); await q.waitForFunction(() => window.__nexoDiag?.startsWith('v2'), null, { timeout: 5000 });
  }],

  ['rollback to the worker live before', 'v2', async (x) => {
    await open(x); await x.p.reload(); await x.shows('before', 'v2');
    x.site.dir = at('old3'); await x.p.reload(); await x.shows('after', 'v3'); await wait(1000);
    await x.shows('settled', 'v3', { waiting: false }); await x.offline('v3');
    x.site.dir = at('v2'); await x.p.reload(); await x.shows('and forward again', 'v2'); await wait(1000); await x.offline('v2');
  }],

  ['the other pages and other addresses', 'v2', async (x) => {
    await open(x);
    await x.p.goto(`${x.site.url}fude.html`); x.ok('Fude', (await x.p.title()) === 'Fude', await x.p.title());
    await x.p.goto(`${x.site.url}install.html`); x.ok('install page', (await x.p.title()).startsWith('Get Nexo'));
    const plain = await x.p.goto(`${x.site.url}icons/icon-192.png`); x.ok('a file is a file', plain.headers()['content-type'] === 'image/png', plain.headers()['content-type']);
    x.site.delay = 8000; const t = Date.now(); await x.p.goto(`${x.site.url}install.html`, { waitUntil: 'commit' }); x.ok('install page on a slow server', Date.now() - t < 4500, `${Date.now() - t} ms`); x.site.delay = 0;
    await x.c.setOffline(true); x.site.drop();
    await x.p.goto(`${x.site.url}fude.html`); x.ok('Fude offline', (await x.p.title()) === 'Fude');
    await x.p.goto(x.site.url); await x.shows('Nexo offline after Fude', 'v2');
  }],

  ['share from another app, and notifications', 'v2', async (x) => {
    await x.c.grantPermissions(['notifications']); await open(x); await x.p.reload(); await x.shows('before', 'v2');
    await x.p.evaluate(() => { const f = document.createElement('form'); f.method = 'POST'; f.enctype = 'multipart/form-data'; f.action = './share-target'; const i = document.createElement('input'); i.name = 'text'; i.value = 'Sample shared words'; f.append(i); document.body.append(f); f.submit(); });
    await x.p.waitForFunction(() => document.body.innerText.includes('Sample shared words'), null, { timeout: 5000 });
    await x.shows('share', 'v2');
    const [worker] = x.c.serviceWorkers();
    const got = await worker.evaluate(async () => {
      const shown = []; const real = self.registration.showNotification.bind(self.registration);
      self.registration.showNotification = (t, o) => { shown.push([t, o.body, o.data.url]); return Promise.resolve(); };
      self.dispatchEvent(new PushEvent('push', { data: JSON.stringify({ data: { title: 'Sample', body: 'Words', url: '#/card/c1' } }) }));
      self.dispatchEvent(new PushEvent('push', { data: 'not json' }));
      self.registration.showNotification = real;
      return shown;
    });
    x.ok('push', JSON.stringify(got) === '[["Sample","Words","#/card/c1"],["Nexo","","#/"]]', JSON.stringify(got));
    await worker.evaluate(async () => {
      const c = (await self.clients.matchAll({ type: 'window' }))[0]; const to = [];
      const real = self.clients.matchAll.bind(self.clients);
      self.clients.matchAll = async () => [{ url: c.url, focus: async () => {}, navigate: async (u) => { to.push(u); return c.navigate(u); } }];
      const e = new Event('notificationclick'); e.notification = { close() {}, data: { url: '#/card/c1' } }; e.waitUntil = (p) => { self.__p = p; };
      self.dispatchEvent(e); await self.__p; self.clients.matchAll = real;
    });
    await x.p.waitForFunction(() => location.hash === '#/card/c1' && document.querySelector('#reply'), null, { timeout: 5000 });
  }],
];
const only = process.argv[2];
const list = jobs.filter(([n]) => !only || n.includes(only));
await Promise.all(Array.from({ length: 5 }, async () => { for (let j; (j = list.shift());) await scenario(...j); }));
await b.close(); rmSync(tmp, { recursive: true, force: true });
console.log(`${bad ? `${bad} failed` : 'all ok'}, ${((Date.now() - started) / 1000).toFixed(0)} s`);
process.exit(bad ? 1 : 0);
