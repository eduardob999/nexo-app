import { createHash } from 'node:crypto';
import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { ANDROID_LATEST } from './src/androidapp';
import { APK } from './src/phoneweb';

/**
 * GitHub Pages serves this app from a sub-path (e.g. /nexo-app/), so the
 * default base is relative. Every emitted URL then resolves against wherever
 * the app happens to live, which keeps the same build working on Pages,
 * Firebase Hosting and `vite preview` without a rebuild.
 *
 * Override with VITE_BASE_PATH=/my-repo/ if you ever need absolute URLs.
 */
const base = process.env['VITE_BASE_PATH'] ?? './';

/** App-shell files that live in public/ and are not part of the JS bundle. */
const SHELL_ASSETS = [
  'index.html',
  'manifest.webmanifest',
  'fude.html',
  'fude.webmanifest',
  'install.html',
  'icons/icon-192.png',
  'icons/badge-96.png',
  'icons/icon-512.png',
  'icons/maskable-512.png',
  'icons/apple-touch-icon.png',
];

/**
 * Vite fingerprints bundle filenames, so the hand-written service worker in
 * public/ cannot know them ahead of time. This plugin rewrites the worker's
 * BUILD_MANIFEST line after the bundle is emitted, giving it the real precache
 * list plus a version string that changes whenever the output changes (which is
 * what causes old caches to be dropped on activate).
 */
function serviceWorkerManifest(): Plugin {
  let outDir = 'dist';
  let bundledAssets: string[] = [];

  return {
    name: 'nexo:service-worker-manifest',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    writeBundle(_options, bundle) {
      bundledAssets = Object.keys(bundle).filter((file) => /\.(js|css|woff2)$/.test(file));
    },
    closeBundle() {
      if (!bundledAssets.length) return;   // the build failed before this, and says why itself
      const swPath = resolve(outDir, 'service-worker.js');
      if (!existsSync(swPath)) {
        this.warn('service-worker.js not found in the build output; precaching is disabled.');
        return;
      }

      const precache = [...SHELL_ASSETS, ...bundledAssets].sort();
      // The worker refuses to install a set with a file missing, so a name that is not in the build would stop every update.
      const missing = precache.filter((p) => !existsSync(resolve(outDir, p)));
      if (missing.length) this.error(`service worker: not in the build: ${missing.join(', ')}`);
      // The worker checks every download against these, so a page of one version is never saved with files of another. Names
      // under assets/ already say what they hold; for the rest the hash also tells whether the saved copy is the same.
      const hashes = Object.fromEntries(precache.map((p) => [p, createHash('sha256').update(readFileSync(resolve(outDir, p))).digest('hex').slice(0, 10)]));
      const version = createHash('sha256').update(JSON.stringify([precache, hashes])).digest('hex').slice(0, 12);
      const manifest = JSON.stringify({ version, precache, hashes });

      const source = readFileSync(swPath, 'utf8');
      const injected = source.replace(
        /const BUILD_MANIFEST = .*?; \/\/ __BUILD_MANIFEST__/,
        `const BUILD_MANIFEST = ${manifest};`,
      );

      if (injected === source) {
        this.warn('Could not find the BUILD_MANIFEST marker in service-worker.js.');
        return;
      }

      writeFileSync(swPath, injected);
    },
  };
}

/** install.html states the version Browse offers, from the same constant, so the two cannot disagree. */
function installPage(): Plugin {
  return {
    name: 'nexo:install-page',
    transformIndexHtml: { order: 'pre', handler: (html) => html.replaceAll('{{version}}', `1.${ANDROID_LATEST}`).replaceAll('{{apk}}', APK) },
  };
}

/**
 * Puts the version in the page, where App.tsx reads it. In the code it gave the entry, and every file that names the entry, a
 * new name at each deploy, so a phone downloaded files again that had not changed. Taken from `define`, so a script can set it.
 */
function versionInPage(): Plugin {
  let version = '';
  return {
    name: 'nexo:version',
    configResolved(config) { version = JSON.parse(String(config.define?.['__APP_VERSION__'] ?? '""')) as string; },
    transformIndexHtml: { order: 'pre', handler: (html) => html.replaceAll('{{build}}', version) },
  };
}

/**
 * Leaves the evaluator of Firestore's Pipelines API out, which Nexo never uses (see src/eco/re2js-stub.ts). The SDK asks at
 * each step whether a query is a pipeline; the answer is always no here, so the build drops everything behind it. The SDK's
 * version is exact in package.json, and a version where the question is written in another way stops the build.
 */
function withoutPipelines(): Plugin {
  return {
    name: 'nexo:without-pipelines',
    apply: 'build',
    transform: {
      filter: { id: /@firebase\/firestore\/dist\/common-[^/]+\.esm\.js/ },
      handler(code) {
        const asked = /(?<!function )__PRIVATE_isPipeline\([\w.[\]]+\)/g;
        const n = code.match(asked)?.length ?? 0;
        if (n < 10) this.error(`Firestore changed: ${n} pipeline checks found. Look at withoutPipelines in vite.config.ts.`);
        let out = code.replace(asked, (m) => 'false'.padEnd(m.length));
        for (const name of ['toEvaluable', 'toCorePipeline', 'stageFromProto']) {
          const start = new RegExp(`function __PRIVATE_${name}\\([\\w, ]*\\) \\{`);
          if (!start.test(out)) this.error(`Firestore changed: no ${name}. Look at withoutPipelines in vite.config.ts.`);
          out = out.replace(start, (m) => `${m} throw new Error('Pipelines are not in this build');`);
        }
        return { code: out, map: null };   // nothing moves to another line, so the source map still fits
      },
    },
  };
}

/**
 * A saved app that opens on Today asks for its file together with the entry and not after it. On a first visit the entry goes
 * first, since what it shows is the sign-in.
 */
function todayWithEntry(): Plugin {
  return {
    name: 'nexo:today-with-entry',
    transformIndexHtml: {
      order: 'post',
      handler(html, { bundle }) {
        if (!bundle || !html.includes("/* today's files */")) return html;
        const chunk = (f: string) => { const c = bundle[f]; return c?.type === 'chunk' ? c : null; };
        const files = (f: string, all = new Set<string>()): Set<string> => { if (!all.has(f)) { all.add(f); for (const i of chunk(f)?.imports ?? []) files(i, all); } return all; };
        const today = Object.keys(bundle).find((f) => chunk(f)?.name === 'Today');
        if (!today) return this.error('no file of its own for Today');
        const late = [...files(today)].filter((f) => !html.includes(f));
        return html.replace("/* today's files */", `if (/^(#\\/?(nexo)?)?$/.test(location.hash)) ${JSON.stringify(late)}.forEach(function (f) { var l = document.createElement('link'); l.rel = 'modulepreload'; l.href = './' + f; document.head.appendChild(l); });`);
      },
    },
  };
}

/** Every module a file needs at once, not counting what it loads later. */
function needs(from: string, info: (id: string) => { importedIds: readonly string[] } | null, all = new Set<string>()): Set<string> {
  if (!all.has(from)) { all.add(from); for (const id of info(from)?.importedIds ?? []) needs(id, info, all); }
  return all;
}
/** Today and what only it and the card screen use, in one file: left alone it became eighteen, 5 KB larger together. */
const TODAY = resolve(import.meta.dirname, 'src/Today.tsx');
const OTHERS = ['src/main.tsx', 'src/modules/fude/standalone.tsx', 'src/modules/fude/index.tsx', 'src/modules/kaji/index.tsx', 'src/modules/kaji/GuestApp.tsx'].map((f) => resolve(import.meta.dirname, f));

const version = JSON.parse(readFileSync(resolve(import.meta.dirname, 'package.json'), 'utf8')).version;

export default defineConfig({
  base,
  // So the About screen states the shipped version rather than a number kept in
  // step by hand, which is a number that eventually is not.
  define: { __APP_VERSION__: JSON.stringify(`${version}+${new Date().toISOString().slice(5, 16).replace(/[-:T]/g, '')}`) },
  plugins: [react(), installPage(), versionInPage(), todayWithEntry(), withoutPipelines(), serviceWorkerManifest()],
  // Firestore imports re2js only for Pipelines expressions, which Nexo does not use; see src/eco/re2js-stub.ts.
  resolve: { alias: { re2js: resolve(import.meta.dirname, 'src/eco/re2js-stub.ts') } },
  // A git worktree links node_modules from the main checkout; let the dev server read the fonts through that link.
  server: { fs: { allow: ['.', realpathSync(resolve(import.meta.dirname, 'node_modules'))] } },
  build: {
    target: 'es2022',
    sourcemap: true,
    // Three pages: Nexo, the Fude module on its own (fude.html), and the Android app's install page. More modules add a line here.
    rollupOptions: {
      input: { main: 'index.html', fude: 'fude.html', install: 'install.html' },
      // The libraries in files of their own: they change with package.json only, so an update of the app does not download them again.
      output: {
        codeSplitting: {
          includeDependenciesRecursively: false,   // each group is only what its line names; Today's imports nothing that imports it
          groups: [
            { name: 'react', test: /node_modules\/(react|react-dom|scheduler)\// },
            { name: (id, ctx) => { const info = (m: string) => ctx.getModuleInfo(m); return needs(TODAY, info).has(id) && !OTHERS.some((f) => needs(f, info).has(id)) ? 'Today' : null; } },
            { name: 'firebase', test: /node_modules\/(firebase\/(app|auth|firestore)|@firebase\/(app|auth|firestore|util|component|logger|webchannel-wrapper)|idb)\// },
          ],
        },
      },
    },
  },
});
