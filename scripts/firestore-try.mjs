/**
 * The real Firestore SDK in a browser, offline and without an account, whole and as Nexo ships it (withoutPipelines in
 * vite.config.ts): the same queries, live and saved, must give the same answers, also when the shipped one opens what the
 * whole one saved. Run after any change of the firebase version.
 *
 *   npm run try:firestore
 */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { build, loadConfigFromFile } from 'vite';
import { browser, ROOT, serve } from './harness/build.mjs';

const app = `
import { initializeApp } from 'firebase/app';
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, disableNetwork, collection, doc, setDoc, updateDoc, deleteDoc, deleteField, increment, writeBatch, query, where, orderBy, limit, limitToLast, onSnapshot, getDocsFromCache, getDocFromCache, documentId } from 'firebase/firestore';
const db = initializeFirestore(initializeApp({ apiKey: 'x', projectId: 'demo-try', appId: 'x' }), { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
const c = collection(db, 'users/u/cards');
window.fill = async () => {
  await disableNetwork(db);
  for (let i = 0; i < 30; i++) void setDoc(doc(c, 'c' + i), { n: i, status: ['open', 'done', 'x'][i % 3], last: { ts: new Date(1.7e12 + i * 1e6).toISOString() }, tags: ['a', 'b'].slice(i % 2), at: new Date(1.7e12 + i) });
  void updateDoc(doc(c, 'c1'), { n: increment(100), status: deleteField() }); void deleteDoc(doc(c, 'c2'));
  const b = writeBatch(db); b.update(doc(c, 'c3'), { 'last.ts': 'zz' }); b.set(doc(c, 'c40'), { n: 40 }, { merge: true }); void b.commit();
};
window.ask = async () => {
  await disableNetwork(db);
  const out = [];
  const q = { all: c, equal: query(c, where('status', '==', 'done')), in: query(c, where('status', 'in', ['open', 'x'])), from: query(c, where('last.ts', '>=', new Date(1.7e12 + 1e7).toISOString())), first: query(c, orderBy('n', 'desc'), limit(5)), last: query(c, orderBy('n'), limitToLast(3)), has: query(c, where('tags', 'array-contains', 'a'), orderBy('n')), id: query(c, where(documentId(), '>=', 'c20')), not: query(c, where('status', '!=', 'open')) };
  for (const [k, v] of Object.entries(q)) {
    out.push([k, (await getDocsFromCache(v)).docs.map((d) => [d.id, d.data()])]);
    const live = await new Promise((ok, no) => { const stop = onSnapshot(v, { includeMetadataChanges: true }, (s) => { ok(s); setTimeout(() => stop()); }, no); });
    out.push([k + ' live', live.docs.map((d) => d.id), live.metadata.fromCache, live.metadata.hasPendingWrites]);
  }
  out.push((await getDocFromCache(doc(c, 'c1'))).data());
  return out;
};`;
const tmp = mkdtempSync(join(tmpdir(), 'firestore-try-'));
writeFileSync(join(tmp, 'app.js'), app);
writeFileSync(join(tmp, 'index.html'), '<!doctype html><link rel="icon" href="data:,"><script type="module" src="./app.js"></script>');
const { config } = await loadConfigFromFile({ command: 'build', mode: 'production' }, resolve(ROOT, 'vite.config.ts'), ROOT);
const cut = config.plugins.flat().filter((p) => p.name === 'nexo:without-pipelines');
const make = (name, plugins) => build({ root: tmp, base: './', configFile: false, logLevel: 'error', plugins, resolve: { alias: { firebase: resolve(ROOT, 'node_modules/firebase') } }, build: { outDir: join(tmp, name), target: 'es2022', chunkSizeWarningLimit: 5000 } });
await Promise.all([make('whole', []), make('shipped', cut)]);

const b = await browser();
const errors = [];
const run = async (first, then) => {
  const site = await serve(join(tmp, first));
  const p = await (await b.newContext()).newPage();
  p.on('pageerror', (e) => errors.push(String(e))); p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await p.goto(site.url); await p.waitForFunction(() => window.ask); await p.evaluate(() => window.fill());
  const before = await p.evaluate(() => window.ask());
  site.dir = join(tmp, then); await p.goto(site.url + '?again'); await p.waitForFunction(() => window.ask);
  const after = await p.evaluate(() => window.ask());
  site.close();
  return JSON.stringify([before, after]);
};
const [whole, shipped, over] = await Promise.all([run('whole', 'whole'), run('shipped', 'shipped'), run('whole', 'shipped')]);
await b.close();
const ok = cut.length === 1 && whole.length > 5000 && whole === shipped && whole === over && !errors.length;
console.log(ok ? 'ok   the same answers, whole and as shipped' : `FAIL ${JSON.stringify({ cut: cut.length, answers: whole.length, shipped: whole === shipped, over: whole === over, errors: errors.slice(0, 3) })}`);
process.exit(ok ? 0 : 1);
