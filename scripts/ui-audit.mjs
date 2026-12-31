/**
 * Renders the preview harness and reports what is broken. Port of Kanjiba's `npm run ui`, cut down to what Nexo needs.
 *
 *   npm run ui                          every screen, every viewport, light and dark
 *   UI_SCREENS=today,thread npm run ui  a subset
 *   UI_OUT=/some/dir npm run ui         PNGs somewhere other than .ui/
 *   UI_BASE=http://127.0.0.1:5173 ...   audit a server that is already running instead of starting one
 *   UI_JOBS=4 ...                       pages open at once (8 by default); the checks and the report order do not change
 *   UI_PART=1/4 ...                     one quarter of the renders, on a port of its own, so parts can run side by side
 *
 * It starts its own dev server on a fixed port with --strictPort and stops it at the end, so it can never audit a stale
 * server left over from earlier. Only the preview harness (#/preview/...) is loaded: invented fixtures, never signed in,
 * never live data.
 *
 * Checks, per screen and viewport: horizontal overflow, tap targets under 44 px at phone width and 24 px at a computer (the part that takes the press, not the
 * part that is drawn), text under 12 px, text under WCAG AA contrast, console errors. At phone width also: nothing drawn over the
 * tab bar at the top, middle and end of the page, and every text field on the screen, focused with half the height left, is not
 * behind a fixed bar and has one focus ring, not two. A new sheet gets these by being listed here. Plus three stated simulations: the keyboard (resizes-content, which is Chrome on Android
 * with interactive-widget=resizes-content, and resizes-visual, which is iOS), a keyboard Tab walk that every focused
 * control shows a ring, and one reduced-motion render. A simulation is not his phone: the keyboard checks prove the
 * app's own measurement reacts, not that a real IME behaves.
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = resolve(process.env.UI_OUT ?? resolve(ROOT, '.ui'));
const [PART, PARTS] = (process.env.UI_PART ?? '1/1').split('/').map(Number);
if (!(PART >= 1 && PART <= PARTS)) throw new Error('UI_PART is i/n, for example 2/4');
const PORT = Number(process.env.UI_PORT ?? 5241) + PART - 1;
const EXECUTABLE = resolve(homedir(), '.cache/ms-playwright/chromium-1148/chrome-linux/chrome');
const MIN_TAP = 44;
/** With a mouse, WCAG 2.2 asks for 24. */
const MIN_CLICK = 24;
const MIN_FONT = 12;
const KEYBOARD_FRACTION = 0.5;

const VIEWPORTS = [
  { name: '390-light', width: 390, height: 844, scheme: 'light' },
  { name: '390-dark', width: 390, height: 844, scheme: 'dark' },
  { name: '1440-light', width: 1440, height: 900, scheme: 'light' },
  { name: '1440-dark', width: 1440, height: 900, scheme: 'dark' },
];

/** name -> preview route. */
const SCREENS = {
  today: '',
  'now-late': 'now-late',
  'now-latewait': 'now-latewait',
  'now-lateroutes': 'now-lateroutes',
  'now-latefail': 'now-latefail',
  thread: 'thread',
  'thread-multi': 'thread-multi',
  kaji: 'sky-1200-clear-1120-subtle',
  browse: 'browse',
  settings: 'settings',
  study: 'study-eco-page-full',
  'study-old': 'study-eco-page-old',
  'today-study': 'eco-page-full',
  find: 'find',
  'find-typed': 'find-q-form',
  'find-shelf': 'find-shelf',
  'find-shelf-typed': 'find-shelf-form',
  upcoming: 'upcoming',
  'upcoming-empty': 'upcoming-empty',
  'upcoming-normal': 'upcoming-normal',
  'upcoming-full': 'upcoming-full',
  notes: 'notes',
  drafts: 'drafts',
  'drafts-day': 'drafts-day',
  'drafts-open': 'drafts-open-s2',
  'drafts-more': 'drafts-more-s4',
  'drafts-need': 'drafts-more-s3',
  'drafts-chat': 'drafts-more-s6',
  'drafts-revised': 'drafts-modify',
  'drafts-replaced': 'drafts-open-s6',
  'outbox-failed': 'outbox-failed',
  join: 'join',
  add: 'add',
  toast: 'toast',
  fude: 'fude-doc',
  'compose-prepare': 'fude-compose-prepare',
  'compose-dictate': 'fude-compose-dictate',
  'talk-new': 'fude-compose-talk-new',
  'talk-placed': 'fude-compose-talk-placed',
  'talk-offer': 'fude-compose-talk-offer',
  'talk-busy': 'fude-compose-talk-busy',
  'talk-ja': 'fude-compose-talk-ja',
  'talk-general': 'fude-compose-talk-general',
  'talk-uneven': 'fude-compose-talk-uneven',
  'talk-final-none': 'fude-compose-talk-final-none',
  'talk-final-busy': 'fude-compose-talk-final-busy',
  'talk-final-fix': 'fude-compose-talk-final-fix',
  'talk-final-ok': 'fude-compose-talk-final-ok',
  'compose-check': 'fude-compose-check',
  'compose-submit': 'fude-compose-submit',
  incoming: 'incoming',
  clipboard: 'clipboard',
  web: 'web',
  'web-type': 'web-type',
  'web-ask': 'web-ask',
  'web-chat': 'web-chat',
  'web-next': 'web-next',
  'web-going': 'web-going',
  'web-away': 'web-away',
  'web-tabs': 'web-tabs',
  signin: 'signin',
  'signin-error': 'signin-error',
  'first-offline': 'first-offline',
  'card-closed': 'card-closed',
  'cards-coming': 'cards-coming',
  'update-bar': 'update-bar',
  'sync-late': 'sync-late',
  plans: 'plans',
  'plans-empty': 'plans-empty',
  'plan-one': 'plan-one',
  'plan-new': 'plan-new',
  chat: 'chat',
  sleep: 'sleep',
  'rest-sheet': 'rest-sheet',
  'sleep-feedback': 'sleep-feedback',
  share: 'share',
  shelf: 'shelf',
  new: 'new',
  money: 'money',
  guest: 'guest',
  // The desktop frame begins at 1100 px, so these are drawn at the wide sizes only.
  desk: 'desk',
  'desk-open': 'desk-open',
  'desk-upcoming': 'desk-upcoming',
  'desk-drafts': 'desk-in-drafts',
  'desk-two-drafts': 'desk-two-drafts-more-s2',
  'desk-two-sent': 'desk-two-drafts-open-t1',
  'desk-two-notes': 'desk-two-notes',
  'desk-browse': 'desk-in-browse',
  'desk-settings': 'desk-in-settings',
  'desk-study': 'desk-in-study',
  'desk-notes': 'desk-in-notes',
  'desk-web': 'desk-in-web',
  'desk-chat': 'desk-in-chat',
  'desk-plans': 'desk-in-plans',
};

/** Every finding fails the run except an element past the edge that the page itself does not scroll to. */
const wanted = process.env.UI_SCREENS ? new Set(process.env.UI_SCREENS.split(',')) : null;

function inspect([minTap, minFont]) {
  // Any colour the browser can write (color-mix comes back as color(srgb ...)) is read by painting one pixel of it.
  const pen = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  const read = new Map();
  const doc = document.documentElement;
  const vw = doc.clientWidth;
  const out = { overflow: [], taps: [], small: [], faint: [] };
  const channel = (v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const parse = (s) => {
    if (!read.has(s)) { pen.clearRect(0, 0, 1, 1); pen.fillStyle = s; pen.fillRect(0, 0, 1, 1); const [r, g, b, a] = pen.getImageData(0, 0, 1, 1).data; read.set(s, { r, g, b, a: a / 255 }); }
    return read.get(s);
  };
  const lum = ({ r, g, b }) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
  const over = (f, b) => ({ r: f.r * f.a + b.r * (1 - f.a), g: f.g * f.a + b.g * (1 - f.a), b: f.b * f.a + b.b * (1 - f.a), a: 1 });
  /** What is behind the text: see-through layers are added up. Null when a picture or gradient is among them, which cannot be judged here. */
  const bgOf = (el) => {
    const layers = [];
    let base = { r: 255, g: 255, b: 255, a: 1 };
    for (let n = el; n; n = n.parentElement) {
      const s = getComputedStyle(n);
      if (s.backgroundImage !== 'none' && n !== document.body && n !== doc) return null;
      const c = parse(s.backgroundColor);
      if (c.a > 0.98) { base = c; break; }
      if (c.a > 0) layers.push(c);
    }
    return layers.reduceRight((b, f) => over(f, b), base);
  };
  /** The part that takes the press: the box, or a ::before or ::after laid over it to make it larger, or the label around a field. */
  const press = (el, box) => {
    let w = box.width, h = box.height;
    for (const p of ['::before', '::after']) {
      const s = getComputedStyle(el, p);
      if (s.content === 'none' || s.position !== 'absolute' || s.pointerEvents === 'none' || getComputedStyle(el).position === 'static') continue;
      w = Math.max(w, parseFloat(s.width) || 0); h = Math.max(h, parseFloat(s.height) || 0);
    }
    const label = el.matches('input, select, textarea') ? el.closest('label')?.getBoundingClientRect() : null;
    return { w: Math.max(w, label?.width ?? 0), h: Math.max(h, label?.height ?? 0) };
  };
  const ratio = (a, b) => { const [l, d] = lum(a) > lum(b) ? [a, b] : [b, a]; return (lum(l) + 0.05) / (lum(d) + 0.05); };
  const scrollsX = (el) => { for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) { const o = getComputedStyle(n).overflowX; if (o === 'auto' || o === 'scroll' || o === 'hidden' || o === 'clip') return true; } return false; };
  const name = (el) => `${el.tagName.toLowerCase()}${typeof el.className === 'string' && el.className ? '.' + el.className.split(' ')[0] : ''}`;
  for (const el of document.querySelectorAll('body *')) {
    const box = el.getBoundingClientRect();
    if (box.width === 0 && box.height === 0) continue;
    const st = getComputedStyle(el);
    // What lies in a closed fold still has a box in Chrome; checkVisibility knows it is not drawn.
    if (st.visibility === 'hidden' || !el.checkVisibility()) continue;
    if ((box.right > vw + 1 || box.left < -1) && !scrollsX(el)) {
      const p = el.parentElement?.getBoundingClientRect();
      if (!p || !(p.right > vw + 1 || p.left < -1)) out.overflow.push(`${name(el)} ${Math.round(box.left)}..${Math.round(box.right)}`);
    }
    const interactive = el.matches('button, a[href], input:not([type=hidden]), select, textarea, [role="button"], summary');
    // A link inside a sentence is as tall as its line.
    const inProse = el.tagName === 'A' && (st.display === 'inline' || [...(el.parentElement?.childNodes ?? [])].some((n) => n.nodeType === 3 && n.textContent.trim()));
    if (interactive && !inProse && (press(el, box).h < minTap - 0.5 || press(el, box).w < minTap - 0.5)) out.taps.push(`${name(el)} ${Math.round(box.width)}x${Math.round(box.height)} "${(el.textContent ?? '').trim().slice(0, 20)}"`);
    const ownText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (!ownText) continue;
    const size = parseFloat(st.fontSize);
    if (size < minFont) out.small.push(`${name(el)} ${size}px`);
    const fg = parse(st.color);
    if (fg && !el.closest('[disabled], :disabled, [aria-hidden="true"]')) {
      const bg = bgOf(el);
      if (!bg) continue;
      const r = ratio(over(fg, bg), bg);
      const w = parseInt(st.fontWeight, 10) || 400;
      const floor = size >= 24 || (size >= 18.66 && w >= 700) ? 3 : 4.5;
      if (r < floor) out.faint.push(`${name(el)} ${r.toFixed(2)}:1 "${el.textContent.trim().slice(0, 20)}"`);
    }
  }
  out.hscroll = doc.scrollWidth > vw + 1;
  return out;
}

/** Points along the tab bar that something else is drawn over, at the top, the middle and the end of the page. */
async function tabsCovered(page) {
  return page.evaluate(async () => {
    const bar = document.querySelector('.tabs');
    if (!bar || getComputedStyle(bar).display === 'none' || document.querySelector('dialog[open], [role=dialog], .sheet, .find-sheet')) return [];
    const hits = new Set();
    const end = document.documentElement.scrollHeight;
    for (const y of [0, end / 2, end]) {
      window.scrollTo({ top: y, behavior: 'instant' });
      await new Promise((r) => { setTimeout(r, 60); });
      const t = bar.getBoundingClientRect();
      for (let x = t.left + 30; x < t.right - 30; x += 8) for (const at of [t.top + 3, (t.top + t.bottom) / 2, t.bottom - 3]) {
        const e = document.elementFromPoint(x, at);
        if (e && !bar.contains(e)) hits.add(`${e.tagName.toLowerCase()}.${String(e.className).split(' ')[0]}`);
      }
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
    return [...hits];
  });
}

/** Every text field of the screen, focused one by one with half the height left: in view, not behind a bar, one ring. */
async function fieldsHidden(page, vp) {
  const fields = await page.$$('textarea, input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]):not([type=range]):not([type=color])');
  const seen = [];
  for (const f of fields) if (seen.length < 10 && await f.evaluate((e) => { const b = e.getBoundingClientRect(); return e.checkVisibility() && !e.disabled && !e.readOnly && b.width > 20 && b.height > 10 && getComputedStyle(e).opacity !== '0'; })) seen.push(f);
  if (!seen.length) return [];
  const found = [];
  for (const [i, f] of seen.entries()) {
    const looks = (e) => { const out = []; for (let n = e, k = 0; n && k < 4; n = n.parentElement, k += 1) { const s = getComputedStyle(n); out.push([s.borderColor, s.boxShadow, s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0 ? s.outlineColor : ''].join('/')); } return out; };
    await page.evaluate(() => document.activeElement?.blur?.());
    await page.waitForTimeout(220);
    const before = await f.evaluate(looks);
    await f.focus();
    if (i === 0) await page.setViewportSize({ width: vp.width, height: Math.round(vp.height * (1 - KEYBOARD_FRACTION)) });
    await page.waitForTimeout(450);
    const after = await f.evaluate(looks);
    const rings = after.filter((x, n) => x !== before[n]).length;
    const bad = await f.evaluate((e) => {
      const q = e.getBoundingClientRect();
      const name = `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : typeof e.className === 'string' && e.className ? '.' + e.className.split(' ')[0] : ''}`;
      // A field with little to spare in the room there is may run past one edge: then the part in view has to be free, two lines of it at least.
      const tall = q.height > window.innerHeight * 0.6;
      const top = tall ? Math.max(q.top, 60) : q.top, end = tall ? Math.min(q.bottom, window.innerHeight - 70) : q.bottom;
      if (tall && end - top < 48) return { name, by: 'the edge of the screen' };
      const at = [top + 6, (top + end) / 2, end - 6].map((y) => (y < 0 || y > window.innerHeight ? 'the edge of the screen' : (() => { const h = document.elementFromPoint(q.left + Math.min(20, q.width / 2), y); return h === e || e.contains(h) || h?.contains(e) || h?.closest('label')?.contains(e) ? '' : `${h?.tagName.toLowerCase()}.${String(h?.className).split(' ')[0]}`; })()));
      return { name: `${name} (${Math.round(q.top)}..${Math.round(q.bottom)} of ${window.innerHeight})`, by: at.find(Boolean) ?? '' };
    });
    if (bad.by) found.push(`${bad.name} behind ${bad.by}`);
    if (rings > 1) found.push(`${bad.name} has ${rings} focus rings`);
  }
  return found;
}

/** With a simulated keyboard up: was it noticed, is the bottom chrome out of the way, is the field still reachable. */
function keyboardState(selector) {
  const found = [];
  const vv = window.visualViewport;
  const fold = vv ? Math.min(window.innerHeight, Math.round(vv.offsetTop + vv.height)) : window.innerHeight;
  if (document.documentElement.dataset.keyboard !== 'open') found.push('data-keyboard is not set');
  for (const sel of ['.tabs', '.fab', '.kaji-fab']) {
    const el = document.querySelector(sel);
    if (el && getComputedStyle(el).display !== 'none') found.push(`${sel} still shown`);
  }
  const field = document.querySelector(selector);
  if (!field) return found.concat(`no ${selector}`);
  const bar = field.closest('.reply-bar, .sheet, .find-sheet') ?? field;
  const b = bar.getBoundingClientRect();
  if (b.bottom > fold + 1) found.push(`${bar.className.split(' ')[0]} bottom ${Math.round(b.bottom)} is ${Math.round(b.bottom - fold)}px into the keyboard`);
  if (b.top < 0) found.push(`${bar.className.split(' ')[0]} cut off at the top`);
  return found;
}

async function startServer() {
  if (process.env.UI_BASE) return { base: process.env.UI_BASE, stop: () => {} };
  const child = spawn(resolve(ROOT, 'node_modules/.bin/vite'), ['--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  const base = `http://127.0.0.1:${PORT}`;
  await new Promise((ok, fail) => {
    const t = setTimeout(() => fail(new Error('dev server did not start in 30 s')), 30_000);
    const seen = (d) => { if (/ready in|Local:/.test(String(d))) { clearTimeout(t); ok(); } };
    child.stdout.on('data', seen);
    child.stderr.on('data', (d) => { if (/error/i.test(String(d)) && !/allow list/.test(String(d))) process.stderr.write(d); });
    child.on('exit', (c) => { clearTimeout(t); fail(new Error(`dev server exited ${c} (port ${PORT} taken?)`)); });
  });
  return { base, stop: () => { child.removeAllListeners('exit'); child.kill('SIGTERM'); } };
}

mkdirSync(OUT, { recursive: true });
const server = await startServer();
const browser = await chromium.launch({ executablePath: EXECUTABLE, args: ['--no-sandbox', '--disable-gpu'] });
let failures = 0;
const report = [];

async function open(vp, route, { reducedMotion = 'no-preference', before } = {}) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, colorScheme: vp.scheme, reducedMotion, deviceScaleFactor: 1, hasTouch: vp.width < 800 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  if (before) await before(page);
  await page.goto(`${server.base}/#/preview${route ? '/' + route : ''}`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  return { ctx, page, errors };
}

/** Each render is one job. Jobs run UI_JOBS at a time; `slot` keeps the report in the order they were listed. */
const jobs = [];
const job = (run) => { const slot = jobs.length; jobs.push(() => run((r) => { (report[slot] ??= []).push(r); })); };

for (const [screen, route] of Object.entries(SCREENS)) {
  if (wanted && !wanted.has(screen)) continue;
  for (const vp of VIEWPORTS) if (vp.width > 1100 || !screen.startsWith('desk')) job(async (say) => {
    const { ctx, page, errors } = await open(vp, route);
    const found = await page.evaluate(inspect, [vp.width < 1100 ? MIN_TAP : MIN_CLICK, MIN_FONT]);
    await page.screenshot({ path: resolve(OUT, `${screen}-${vp.name}.png`), fullPage: false });
    if (vp.width < 1100) {
      found.covered = await tabsCovered(page);
      if (vp.scheme === 'light') found.fields = await fieldsHidden(page, vp);
    }
    if (found.hscroll || errors.length || ['taps', 'small', 'faint', 'covered', 'fields'].some((k) => found[k]?.length)) failures += 1;
    say({ screen, vp: vp.name, ...found, errors });
    await ctx.close();
  });
}

/* Keyboard, both browser behaviours, on the two places he types most: a card's reply bar and the Add sheet. */
const kb = [['thread', 'thread', '#reply'], ['thread-multi', 'thread-multi', '#reply'], ['add', 'add', '#add-text'], ['notes', 'notes', '#memo-text'], ['find', 'find', '.find-field input'], ['find-shelf-typed', 'find-shelf-form', '.find-field input']];
for (const [screen, route, sel] of kb) {
  if (wanted && !wanted.has(screen)) continue;
  const vp = VIEWPORTS[0];
  job(async (say) => {
    const { ctx, page, errors } = await open(vp, route);
    await page.focus(sel);
    await page.setViewportSize({ width: vp.width, height: Math.round(vp.height * (1 - KEYBOARD_FRACTION)) });
    await page.waitForTimeout(300);
    await page.evaluate((s) => document.querySelector(s)?.scrollIntoView({ block: 'nearest' }), sel);
    const found = await page.evaluate(keyboardState, sel);
    await page.screenshot({ path: resolve(OUT, `${screen}-keyboard-390x${Math.round(vp.height * (1 - KEYBOARD_FRACTION))}.png`) });
    if (found.length || errors.length) failures += 1;
    say({ screen, vp: 'keyboard resizes-content', keyboard: found, errors });
    await ctx.close();
  });
  job(async (say) => {
    const before = (page) => page.addInitScript((f) => {
      const vv = window.visualViewport; if (!vv) return; let up = false;
      Object.defineProperty(vv, 'height', { configurable: true, get: () => (up ? window.innerHeight - Math.round(window.innerHeight * f) : window.innerHeight) });
      window.__kb = () => { up = true; vv.dispatchEvent(new Event('resize')); };
    }, KEYBOARD_FRACTION);
    const { ctx, page, errors } = await open(vp, route, { before });
    await page.focus(sel);
    await page.evaluate(() => window.__kb?.());
    await page.waitForTimeout(300);
    const found = await page.evaluate(keyboardState, sel);
    await page.screenshot({ path: resolve(OUT, `${screen}-keyboard-ios-390.png`) });
    if (found.length || errors.length) failures += 1;
    say({ screen, vp: 'keyboard resizes-visual', keyboard: found, errors });
    await ctx.close();
  });
}

/* Keyboard Tab walk on Today: every control that takes focus must show a ring. */
if (!wanted || wanted.has('today')) job(async (say) => {
  const { ctx, page } = await open({ ...VIEWPORTS[2] }, '');
  const noRing = new Set();
  const clippedRing = new Set();
  let visited = 0;
  for (let i = 0; i < 60; i += 1) {
    await page.keyboard.press('Tab');
    const r = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const s = getComputedStyle(el);
      const ring = (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2) || /\d+px \d+px 0px [1-9]/.test(s.boxShadow);
      // A ring drawn outside the box is cut off by an ancestor that clips its overflow.
      const reach = Math.max(0, parseFloat(s.outlineWidth) + parseFloat(s.outlineOffset));
      const b = el.getBoundingClientRect();
      let clipped = false;
      for (let n = el.parentElement; n && n !== document.body && reach > 0; n = n.parentElement) {
        const o = getComputedStyle(n);
        if (!/hidden|clip|auto|scroll/.test(o.overflowX + o.overflowY)) continue;
        const p = n.getBoundingClientRect();
        if (b.left - reach < p.left - 0.5 || b.right + reach > p.right + 0.5 || b.top - reach < p.top - 0.5 || b.bottom + reach > p.bottom + 0.5) { clipped = true; break; }
      }
      return { ring, clipped, what: `${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} "${(el.textContent ?? '').trim().slice(0, 18)}"` };
    });
    if (!r) continue;
    visited += 1;
    if (!r.ring) noRing.add(r.what);
    else if (r.clipped) clippedRing.add(r.what);
    if (i === 3) await page.screenshot({ path: resolve(OUT, 'today-focus-1440-light.png') });
  }
  if (noRing.size || clippedRing.size) failures += 1;
  say({ screen: 'today', vp: 'tab walk', visited, noRing: [...noRing], clippedRing: [...clippedRing] });
  await ctx.close();
});

/* One reduced-motion render, for anything animated (the toast). */
if (!wanted || wanted.has('toast')) job(async (say) => {
  const { ctx, page, errors } = await open(VIEWPORTS[0], 'toast', { reducedMotion: 'reduce' });
  await page.screenshot({ path: resolve(OUT, 'toast-390-light-reduced.png') });
  if (errors.length) failures += 1;
  say({ screen: 'toast', vp: 'reduced motion', errors });
  await ctx.close();
});

const mine = jobs.filter((_, i) => i % PARTS === PART - 1);
const started = Date.now();
try {
  // One page first, alone: it makes the dev server transform the modules once instead of eight times at the same moment.
  { const { ctx } = await open(VIEWPORTS[0], ''); await ctx.close(); }
  let next = 0;
  await Promise.all(Array.from({ length: Math.max(1, Number(process.env.UI_JOBS ?? 8)) }, async () => {
    while (next < mine.length) { const run = mine[next]; next += 1; await run(); }
  }));
} finally {
  await browser.close();
  server.stop();
}

for (const r of report.flat()) {
  const lines = [];
  for (const k of ['overflow', 'taps', 'small', 'faint', 'covered', 'fields', 'keyboard', 'noRing', 'clippedRing', 'errors']) if (r[k]?.length) lines.push(`    ${k}: ${r[k].slice(0, 6).join(' | ')}${r[k].length > 6 ? ` (+${r[k].length - 6})` : ''}`);
  if (r.hscroll) lines.push('    PAGE SCROLLS SIDEWAYS');
  if (r.visited !== undefined) lines.push(`    tab stops visited: ${r.visited}`);
  console.log(`${r.screen} @ ${r.vp}${lines.length ? '\n' + lines.join('\n') : ': clean'}`);
}
console.log(`\n${mine.length} renders in ${Math.round((Date.now() - started) / 1000)} s. PNGs in ${OUT}. ${failures ? `${failures} blocking problem(s): sideways scroll, console errors, small targets or text, faint text, a covered tab bar or field, keyboard or focus.` : 'No blocking problems.'}`);
process.exit(failures ? 1 : 0);
