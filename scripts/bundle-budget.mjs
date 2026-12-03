/**
 * Fails the build when the bundle grows past its budget. Runs as `postbuild`.
 *
 * Entry JS is what a page needs before it can paint: its module script plus every chunk it modulepreloads, read from
 * the built HTML. Everything else is a lazy chunk, loaded when a screen is opened. Sizes are gzip, which is what the
 * phone downloads.
 *
 * Budgets are a ratchet: lower them when a change makes room, never raise them to let a change through.
 *   2026-12-04: entry 300 KB set at N1. Measured by this script (KiB, gzip -9): index.html 396.2 before code splitting, 267.3 after.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const DIST = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const KB = 1024;
const BUDGET = { entry: 300 * KB, lazy: 120 * KB, css: 30 * KB };

const gz = (file) => gzipSync(readFileSync(resolve(DIST, file)), { level: 9 }).length;
const kb = (n) => `${(n / KB).toFixed(1)} KB`;
const problems = [];
const inEntry = new Set();

for (const page of readdirSync(DIST).filter((f) => f.endsWith('.html'))) {
  const html = readFileSync(resolve(DIST, page), 'utf8');
  const files = [...html.matchAll(/<(?:script[^>]*\bsrc|link[^>]*rel="modulepreload"[^>]*\bhref)="\.?\/?([^"]+\.js)"/g)].map((m) => m[1]);
  files.forEach((f) => inEntry.add(f));
  const total = files.reduce((t, f) => t + gz(f), 0);
  console.log(`entry ${page}: ${kb(total)} gzip over ${files.length} file(s), budget ${kb(BUDGET.entry)}`);
  if (total > BUDGET.entry) problems.push(`${page} entry JS ${kb(total)} > ${kb(BUDGET.entry)}`);
}

const assets = readdirSync(resolve(DIST, 'assets'));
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
