/**
 * A production build of the real app that needs no account: firebase/* is replaced by the stand-in beside this file, which
 * holds invented cards and logs every listener and read on `window.__fs`. For scripts that measure or try things in a browser.
 */
import { homedir } from 'node:os';
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { chromium } from 'playwright-core';
import { build as vite, loadConfigFromFile, mergeConfig } from 'vite';

const HERE = dirname(fileURLToPath(import.meta.url));
export const ROOT = resolve(HERE, '../..');

export async function build(outDir, version, { profile = false } = {}) {
  const { config } = await loadConfigFromFile({ command: 'build', mode: 'production' }, resolve(ROOT, 'vite.config.ts'), ROOT);
  const at = (f) => resolve(HERE, f);
  await vite(mergeConfig(config, {
    root: ROOT, configFile: false, logLevel: 'error',
    define: { __APP_VERSION__: JSON.stringify(version), 'import.meta.env.VITE_FIREBASE_API_KEY': '"fake"', 'import.meta.env.VITE_FIREBASE_PROJECT_ID': '"fake"' },
    resolve: { alias: { 'firebase/app': at('app.ts'), 'firebase/auth': at('auth.ts'), 'firebase/firestore': at('firestore.ts'),
      ...(profile ? { 'react-dom/client': resolve(ROOT, 'node_modules/react-dom/profiling.js') } : {}) } },
    // As a release would: something in the app's own code differs too, and not only the version in the page.
    plugins: [{ name: 'harness:other-code', transform: (code, id) => (id.endsWith('/src/main.tsx') ? `${code}\nwindow.__code = ${JSON.stringify(version)};` : null) }],
    build: { outDir, emptyOutDir: true, sourcemap: false, minify: !profile, chunkSizeWarningLimit: 5000 },
  }));
}

const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', png: 'image/png', woff2: 'font/woff2', webmanifest: 'application/manifest+json' };
/** A site that can be slow, fail for some files, or be redeployed: change the fields of the returned object while it runs. */
export async function serve(dir) {
  const site = { dir, delay: 0, fail: () => false, swap: {}, hits: [], url: '', close: () => {} };
  const server = createServer(async (q, r) => {
    const path = new URL(q.url, 'http://x').pathname;
    site.hits.push(path);
    if (site.delay) await new Promise((ok) => setTimeout(ok, site.delay));
    if (site.fail(path)) { q.socket.destroy(); return; }
    const file = site.swap[path] ?? resolve(site.dir, `.${path === '/' ? '/index.html' : path}`);
    if (!existsSync(file) || !statSync(file).isFile()) { r.writeHead(404); r.end('not found'); return; }
    const body = gzipSync(readFileSync(file));
    // As GitHub Pages: ten minutes in the browser's own cache.
    r.writeHead(200, { 'Content-Type': TYPES[file.split('.').pop()] ?? 'text/plain', 'Content-Encoding': 'gzip', 'Content-Length': body.length, 'Cache-Control': 'max-age=600' });
    r.end(body);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  site.url = `http://127.0.0.1:${server.address().port}/`;
  site.close = () => { server.close(); server.closeAllConnections(); };
  site.drop = () => server.closeAllConnections();
  return site;
}

// A recent Chromium on purpose: 131 puts off looking for a new service worker for up to 15 s while the page is busy.
export const browser = () => chromium.launch({
  executablePath: process.env.CHROME ?? `${homedir()}/.cache/ms-playwright/chromium-1260/chrome-linux64/chrome`,
  args: ['--no-sandbox', '--disable-gpu', '--js-flags=--expose-gc', '--enable-precise-memory-info'],
});
