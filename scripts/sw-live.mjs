/** After a deploy: every file the live service worker asks for is there and holds what its manifest says, so phones can update. Then it opens and reopens offline. */
import { createHash } from 'node:crypto';
import { browser } from './harness/build.mjs';

const site = process.argv[2] ?? 'https://eduardob999.github.io/nexo-app/';
const sw = await (await fetch(`${site}service-worker.js`, { cache: 'no-store' })).text();
const m = JSON.parse(sw.match(/const BUILD_MANIFEST = (\{.*?\});/)[1]);
const bad = [];
await Promise.all(m.precache.map(async (p) => {
  const r = await fetch(site + p);
  const h = createHash('sha256').update(Buffer.from(await r.arrayBuffer())).digest('hex').slice(0, 10);
  if (!r.ok || (m.hashes[p] && h !== m.hashes[p])) bad.push(`${r.status} ${p} ${h}`);
}));
console.log(`version ${m.version}: ${m.precache.length} files, ${bad.length} wrong`, bad.slice(0, 5).join('\n'));
const b = await browser(); const c = await b.newContext(); const p = await c.newPage(); const errors = [];
p.on('pageerror', (e) => errors.push(String(e)));
await p.goto(site); await p.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 30_000 });
await p.waitForFunction(() => (document.getElementById('root')?.innerText ?? '').length > 20); const online = await p.textContent('#root'); await c.setOffline(true); await p.reload(); await p.waitForFunction(() => (document.getElementById('root')?.innerText ?? '').length > 20);
const offline = await p.textContent('#root'); await b.close();
console.log(online === offline ? 'opens offline the same' : 'DIFFERENT offline', JSON.stringify(offline.slice(0, 80)), errors.length ? errors : 'no errors');
process.exit(bad.length || online !== offline || errors.length ? 1 : 0);
