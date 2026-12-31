/**
 * Fails the build when the bundle grows past its budget. Runs as `postbuild`.
 *
 * Entry JS is what a page needs before it can paint: its module script plus every chunk it modulepreloads, read from
 * the built HTML. Everything else is a lazy chunk, loaded when a screen is opened. Sizes are gzip, which is what the
 * phone downloads.
 *
 * Budgets are a ratchet: lower them when a change makes room, never raise them to let a change through.
 *   2026-12-04: entry 300 KB set at N1. Measured by this script (KiB, gzip -9): index.html 396.2 before code splitting, 267.3 after.
 *   2026-12-31: index.html 296.5 before Today got its own file and Firestore lost its Pipelines, 252.9 after. Set to 268.
 *   What opening on Today needs in all is watched too, so code is not only moved out of sight: 297.3 now, set to 312.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const DIST = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const KB = 1024;
const BUDGET = { 'index.html': 268 * KB, 'fude.html': 300 * KB, 'install.html': 20 * KB, today: 312 * KB, lazy: 120 * KB, css: 30 * KB };

const gz = (file) => gzipSync(readFileSync(resolve(DIST, file)), { level: 9 }).length;
const kb = (n) => `${(n / KB).toFixed(1)} KB`;
const problems = [];
const inEntry = new Set();
let index = [];

for (const page of readdirSync(DIST).filter((f) => f.endsWith('.html'))) {
  const html = readFileSync(resolve(DIST, page), 'utf8');
  const files = [...html.matchAll(/<(?:script[^>]*\bsrc|link[^>]*rel="modulepreload"[^>]*\bhref)="\.?\/?([^"]+\.js)"/g)].map((m) => m[1]);
  files.forEach((f) => inEntry.add(f));
  const total = files.reduce((t, f) => t + gz(f), 0);
  console.log(`entry ${page}: ${kb(total)} gzip over ${files.length} file(s), budget ${kb(BUDGET[page])}`);
  if (!(total <= BUDGET[page])) problems.push(`${page} entry JS ${kb(total)} > ${kb(BUDGET[page])}`);
  if (page === 'index.html') index = files;
}

const assets = readdirSync(resolve(DIST, 'assets'));
// Today's own file and everything it imports, on top of the entry.
const first = new Set(index);
const withImports = (f) => { if (first.has(f)) return; first.add(f); for (const m of readFileSync(resolve(DIST, f), 'utf8').matchAll(/(?:from|import)\s*["']\.\/([^"']+\.js)["']/g)) withImports(`assets/${m[1]}`); };
const today = assets.find((a) => /^Today-.*\.js$/.test(a));
if (!today) problems.push('no file of its own for Today');
else {
  withImports(`assets/${today}`);
  const total = [...first].reduce((t, f) => t + gz(f), 0);
  console.log(`opening on Today: ${kb(total)} gzip over ${first.size} file(s), budget ${kb(BUDGET.today)}`);
  if (total > BUDGET.today) problems.push(`opening on Today ${kb(total)} > ${kb(BUDGET.today)}`);
}
let biggest = ['', 0];
for (const f of assets.filter((a) => a.endsWith('.js'))) {
  const rel = `assets/${f}`;
  if (inEntry.has(rel)) continue;
  const n = gz(rel);
  if (n > biggest[1]) biggest = [f, n];
  if (n > BUDGET.lazy) problems.push(`lazy chunk ${f} ${kb(n)} > ${kb(BUDGET.lazy)}`);
}
console.log(`largest lazy chunk: ${biggest[0]} ${kb(biggest[1])}, budget ${kb(BUDGET.lazy)}`);
for (const f of assets.filter((a) => a.endsWith('.css'))) {
  const n = gz(`assets/${f}`);
  console.log(`css ${f}: ${kb(n)}, budget ${kb(BUDGET.css)}`);
  if (n > BUDGET.css) problems.push(`css ${f} ${kb(n)} > ${kb(BUDGET.css)}`);
}

if (problems.length) {
  console.error(`\nBundle over budget:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
