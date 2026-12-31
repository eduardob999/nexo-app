/**
 * Fude's list from the PC's small index, in the built app with invented documents: what is read, what is shown while a document
 * loads, going back after an edit, and a phone whose account has no index yet.
 *
 *   node scripts/fude-try.mjs
 */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { browser, build, serve } from './harness/build.mjs';

const dir = mkdtempSync(join(tmpdir(), 'fude-try-'));
await build(dir, 'fude');
const [site, b] = [await serve(dir), await browser()];
let bad = 0;
const say = (ok, what, more = '') => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', what, more); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const open = async (index) => {
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(String(e))); p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await p.goto(site.url); await p.waitForFunction(() => window.__store); await wait(600);
  await p.evaluate((index) => {
    const iso = (ms) => new Date(Date.now() + ms).toISOString();
    const rows = [];
    for (let i = 0; i < 25; i++) {
      const d = { title: `Sample report ${i}`, profile: 'report-en', text: 'some words here '.repeat(20), createdAt: iso(-9e8), updatedAt: iso(-(i + 1) * 36e5), flow: { v: 2, step: 7 } };
      window.__store.set(`users/u1/documents/fd${i}`, d);
      rows.push({ id: `fd${i}`, title: d.title, updatedAt: d.updatedAt, words: 60, step: 7 });
    }
    if (index) window.__store.set('users/u1/meta/fudeIndex', { v: 1, updatedAt: iso(-6e5), docs: rows });
    window.__fs.length = 0; location.hash = '#/homework';
  }, index);
  await p.waitForSelector('.shelf-fude .sh-first'); await wait(150);
  return { p, errors, reads: () => p.evaluate(() => window.__fs.filter((x) => (x.op === 'attach' || x.op === 'get') && /\/documents$|\/documents\/fd\d+$|fudeIndex/.test(x.path)).reduce((t, x) => t + (x.path.endsWith('fudeIndex') ? 1 : x.k.includes('updatedAt') ? 1 : x.n), 0)) };
};
/** Open ones only; the invented cards add some that are not begun. */
const count = (p) => p.locator('.shelf-fude .sh-first[href*="/fd"], .shelf-fude .sh-list a[href*="/fd"]').count();

const [a, c] = await Promise.all([open(true), open(false)]);
say(await count(a.p) === 25 && await count(c.p) === 25, 'the list has every document, with the index and without');
const [ra, rc] = [await a.reads(), await c.reads()];
say(ra <= 2 && rc >= 25, 'reads to show the list', `${ra} with the index, ${rc} without`);

// Slow network: opening says so, and never that the document is not here.
const p = a.p;
await p.evaluate(() => { window.__lat = 700; });
await p.click('.shelf-fude .sh-list a[href$="/fd3"]'); await wait(150);
const meanwhile = await p.locator('main').innerText();
say(!/not here/.test(meanwhile) && /Opening/.test(meanwhile), 'while a document loads', JSON.stringify(meanwhile.slice(0, 40)));
await p.waitForFunction(() => /Sample report/.test(document.querySelector('main')?.innerText ?? ''), null, { timeout: 5000 });
say(true, 'the document opens');
await p.evaluate(() => { window.__lat = 5; });

// A change that does not touch updatedAt, made while the document is open, is in the list at once on going back.
const id = await p.evaluate(() => location.hash.split('/').pop());
await p.evaluate((id) => window.__touch(`users/u1/documents/${id}`, { flow: { v: 2, step: 10, submittedAt: new Date().toISOString() } }), id); await wait(100);
await p.evaluate(() => { location.hash = '#/homework'; }); await p.waitForSelector('.shelf-fude'); await wait(200);
say(await count(p) === 24, 'a report submitted a moment ago has left the open ones');
await p.evaluate(() => window.__touch('users/u1/documents/fdnew', { title: 'Brand new text', profile: 'report-en', text: 'x', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() })); await wait(200);
say(await p.getByText('Brand new text').count() === 1, 'a document made since the index was written is there');
await p.evaluate(() => { location.hash = '#/homework/fdgone'; }); await wait(400);
say(/not here/.test(await p.locator('main').innerText()), 'a document that does not exist says so');
say(a.errors.length + c.errors.length === 0, 'no errors', [...a.errors, ...c.errors].slice(0, 3).join(' | '));
if (process.argv[2]) await c.p.screenshot({ path: process.argv[2] });
await b.close(); site.close();
process.exit(bad ? 1 : 0);
