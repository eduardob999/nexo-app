/* eslint-env serviceworker */

/**
 * App-shell service worker for Nexo.
 *
 * Scope: the HTML, JS, CSS and icons that make the app boot offline. It does
 * not touch Firestore or Google traffic — Firestore keeps its own IndexedDB
 * cache and write queue, and caching auth responses would be actively harmful.
 *
 * There is no static data to precache: the cards come from Firestore, which
 * keeps its own cache, so what is precached is the shell alone. "Opens on the
 * train with no signal" is the whole point.
 *
 * The line below is rewritten during `npm run build` by the
 * `nexo:service-worker-manifest` plugin in vite.config.ts, which fills in the
 * fingerprinted bundle filenames and a version derived from them. The literal
 * here is only what the file looks like in the repo.
 */
const BUILD_MANIFEST = { version: 'dev', precache: [], hashes: {} }; // __BUILD_MANIFEST__

const CACHE_NAME = `nexo-shell-${BUILD_MANIFEST.version}`;
const SCOPE = self.registration.scope;

/** Resolve a manifest entry against the worker's scope, not the request page. */
function scoped(path) {
  return new URL(path, SCOPE).toString();
}

const INDEX_URL = scoped('index.html');

const INSTALL_URL = scoped('install.html');
const INSTALL_WAIT = 3000;

/**
 * Three pages share this worker: Nexo (index.html), Fude on its own (fude.html) and the Android install page
 * (install.html). Each is saved and answered under its own name. Any other address in the scope is not a page of the
 * app and goes to the network ('' here).
 */
function pageKey(request) {
  const url = new URL(request.url);
  url.search = '';
  url.hash = '';
  const at = url.toString();
  if (at === SCOPE) return INDEX_URL;
  return [INDEX_URL, scoped('fude.html'), INSTALL_URL].includes(at) ? at : '';
}

/**
 * A cached copy carrying only the headers that describe the content.
 *
 * Storing a response exactly as it arrived means storing the origin's transport
 * headers with it, and one legal combination of those makes the stored copy
 * unusable: a `Content-Encoding: gzip` alongside `Transfer-Encoding: chunked`
 * is replayed to the subresource loader, which tries to decode a body the
 * Response has already decoded, and the load fails with ERR_FAILED.
 *
 * It is not hypothetical. `vite preview` sends exactly that pair, and against
 * it the app did not boot offline at all — the shell was served from cache and
 * then its stylesheet and its bundle both failed, so nothing mounted. GitHub
 * Pages sends `Content-Length` instead and is unaffected, which is why this
 * survived to be found by a script rather than by someone on a train.
 *
 * The body is read out and stored as bytes, with `Content-Type` and nothing
 * else. Transport is the origin's business and has no place in a cache.
 */
async function forCache(response, hash) {
  const headers = {};
  if (response.headers.get('Content-Type')) headers['Content-Type'] = response.headers.get('Content-Type');
  if (hash) headers[HASH_HEADER] = hash;
  return new Response(await response.blob(), { status: 200, statusText: 'OK', headers });
}

/** This version's copy first, then one an earlier version left. */
async function stored(request) {
  return (await (await caches.open(CACHE_NAME)).match(request)) ?? caches.match(request);
}

/** Which contents a stored copy holds, for files whose name does not say. */
const HASH_HEADER = 'X-Content-Hash';
/** In a cache from the start of its install to the end, so a half-filled one is never taken for a version of the app. */
const UNFINISHED = scoped('__unfinished');

/**
 * The copy already on the phone, when it is the same file: a name under assets/ never changes its contents, and any
 * other file is compared by hash. Otherwise nothing, and it is downloaded.
 */
async function alreadyHere(path, url, hash) {
  const old = await stored(url);
  return old && (path.startsWith('assets/') || old.headers.get(HASH_HEADER) === hash) ? old : null;
}

/** The first characters of the SHA-256, as vite.config.ts writes them in the manifest. */
async function digest(bytes) {
  const all = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(all.slice(0, 5), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** One file, checked against the manifest: a page from another version, or an error page sent as a file, is refused. */
async function download(path, url, hash) {
  const response = await fetch(new Request(url, { cache: 'reload' }));
  if (!response.ok) throw new Error(`${response.status} for ${path}`);
  const bytes = await response.arrayBuffer();
  if (hash && (await digest(bytes)) !== hash) throw new Error(`other contents for ${path}`);
  return forCache(new Response(bytes, { headers: response.headers }), hash);
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      await cache.put(UNFINISHED, new Response(''));

      // All or nothing. The page and its files are one set, and a version with a file missing opens blank offline, so
      // one failure fails the install: the version in use stays, and the page asks again (registerServiceWorker.ts).
      // allSettled, so what did arrive is kept and the next try downloads only the rest.
      const results = await Promise.allSettled(
        BUILD_MANIFEST.precache.map(async (path) => {
          const url = scoped(path);
          const hash = BUILD_MANIFEST.hashes[path];
          const kept = await alreadyHere(path, url, hash);
          await cache.put(url, kept ?? (await download(path, url, hash)));
        }),
      );
      const failed = results.filter((result) => result.status === 'rejected');
      if (failed.length > 0) throw new Error(`[sw] ${failed.length} file(s) missing, first: ${failed[0].reason}`);

      // Read back by name: another worker's clean-up may have removed this cache while it was being filled.
      const now = await caches.open(CACHE_NAME);
      const here = new Set((await now.keys()).map((r) => r.url));
      if (BUILD_MANIFEST.precache.some((path) => !here.has(scoped(path)))) throw new Error('[sw] the saved files went away');
      await now.delete(UNFINISHED);

      // Deliberately *not* skipWaiting() here.
      //
      // Taking over immediately means a deploy can swap the assets under
      // someone mid-practice, and the page reloads to match — losing the run
      // they were part-way through. A new build now waits until the page asks,
      // which it does when the user presses "Update" (see the SKIP_WAITING
      // handler at the bottom of this file).
      //
      // On a *first* install there is no controller, so the worker activates
      // straight away regardless. This only defers updates.
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const whole = [];
      for (const name of await caches.keys()) {
        if (!name.startsWith('nexo-shell-') || name === CACHE_NAME) continue;
        if (await (await caches.open(name)).match(UNFINISHED)) await caches.delete(name);
        else whole.push(name);
      }
      // A page opened before the update still asks for its own files, which the site no longer has, so the two versions
      // before this one stay. Deleting them at once broke Chat on a phone that was open during an update (25 Dec 2026).
      await Promise.all(whole.slice(0, -2).map((name) => caches.delete(name)));

      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  const url = new URL(request.url);

  // The Android share sheet posts here (see share_target in the manifest).
  if (request.method === 'POST' && url.origin === self.location.origin && url.pathname.endsWith('/share-target')) {
    event.respondWith(handleShare(event));
    return;
  }

  if (request.method !== 'GET') return;

  // Everything cross-origin — Firestore, Identity Toolkit, Google avatars —
  // goes straight to the network.
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(handleNavigation(event));
    return;
  }

  event.respondWith(handleAsset(event));
});

/**
 * A page load is answered from this version's saved copy, at once, whatever the signal. On a weak connection the app
 * used to stay blank for as long as the server was slow, with everything it needed already on the phone.
 *
 * The page is never saved from a navigation: only an install saves it, together with every file it names. A newer
 * version is found by the update check the page makes when it opens, and shows after Update.
 *
 * The Android install page states a version and needs a connection anyway, so it asks the network first, for a moment.
 */
async function handleNavigation(event) {
  const { request } = event;
  const key = pageKey(request);
  const saved = key && (await (await caches.open(CACHE_NAME)).match(key));

  if (saved && key !== INSTALL_URL) return saved;

  try {
    const fromNet = fetch(request);
    if (!saved) return await fromNet;
    const slow = new Promise((_, reject) => setTimeout(() => reject(new Error('slow')), INSTALL_WAIT));
    return await Promise.race([fromNet, slow]);
  } catch {
    const cached = saved || (await stored(key || INDEX_URL));

    if (cached) return cached;

    return new Response(
      '<!doctype html><meta charset="utf-8"><title>Offline</title>' +
        '<body style="font-family:system-ui;padding:2rem">' +
        '<h1>Offline</h1><p>Open this app once while connected, then it will work without a connection.</p>',
      { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
    );
  }
}

/**
 * Cache-first for static assets.
 *
 * Vite fingerprints the bundle filenames, so a cached asset URL can never be
 * stale — a new build produces new URLs, and the old cache is dropped whole on
 * activate.
 */
async function handleAsset(event) {
  const request = event.request;

  const cached = await stored(request);
  if (cached) return cached;

  // A miss falls through to the network, and a network failure propagates as it
  // normally would — the page decides how to degrade.
  const response = await fetch(request);

  // Only store real, complete, same-origin responses: opaque and partial
  // responses would poison the cache with bodies we cannot read back.
  if (response.ok && response.type === 'basic') {
    event.waitUntil(store(request, response.clone()));
  }

  return response;
}

/**
 * A share from another app: keep what arrived in its own cache, then send the page to the app, which asks where it goes.
 * The cache holds `meta` (title, text, url, file names) and `file/<n>` per file. The page empties it once handled.
 */
const SHARE_CACHE = 'nexo-share';
async function handleShare(event) {
  try {
    const form = await event.request.formData();
    const cache = await caches.open(SHARE_CACHE);
    for (const key of await cache.keys()) await cache.delete(key);
    const files = form.getAll('files').filter((f) => typeof f !== 'string');
    const names = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      names.push({ name: f.name || `shared-${i + 1}`, type: f.type || 'application/octet-stream', lastModified: f.lastModified || Date.now() });
      await cache.put(scoped(`share-file/${i}`), new Response(f, { headers: { 'Content-Type': f.type || 'application/octet-stream' } }));
    }
    const str = (k) => (typeof form.get(k) === 'string' ? form.get(k) : '');
    const meta = { title: str('title'), text: str('text'), url: str('url'), files: names, at: Date.now() };
    await cache.put(scoped('share-meta'), new Response(JSON.stringify(meta), { headers: { 'Content-Type': 'application/json' } }));
  } catch (e) {
    console.warn('[sw] share failed', e);
  }
  return Response.redirect(scoped('?share=1'), 303);
}

/** Normalise and store, as one thing that can be handed to `waitUntil`. */
async function store(key, response) {
  const cache = await caches.open(CACHE_NAME);
  await cache.put(key, await forCache(response));
}

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    void self.skipWaiting();
  }
});

/**
 * Push from the sync on his computer (Firebase Cloud Messaging, data-only). The payload carries title, body and a
 * route in the app. A notification must always be shown, so anything unreadable still produces one.
 */
const VIBRATIONS = {
  gentle: [300, 200, 300, 200, 300],
  strong: [600, 200, 600, 200, 600, 200, 600, 200, 600],
  urgent: [1000, 300, 1000, 300, 1000, 300, 1000, 300, 1000, 300, 1000],
};

self.addEventListener('push', (event) => {
  let d = {};
  try {
    const j = event.data ? event.data.json() : {};
    d = j.data || j.notification || j;
  } catch {
    d = {};
  }
  const title = d.title || 'Nexo';
  event.waitUntil(self.registration.showNotification(title, {
    body: d.body || '',
    tag: d.tag || undefined,
    icon: 'icons/icon-192.png',
    badge: 'icons/badge-96.png',
    data: { url: d.url || '#/' },
    // Every kind of notification buzzes in its own rhythm, since Android gives a web app only one sound.
    vibrate: VIBRATIONS[d.pattern] || VIBRATIONS.gentle,
    // Without this a second notice in the same place (the ten-minute call after the one an hour ahead) arrives in silence.
    renotify: Boolean(d.tag),
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const hash = (event.notification.data && event.notification.data.url) || '#/';
  const target = new URL(hash, self.registration.scope).href;
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    // Nexo's own window only: Fude and the quick chat are windows of their own, and what is written there stays.
    const c = all.find((w) => pageKey(w) === pageKey({ url: target }) && !new URL(w.url).searchParams.has('quick'));
    if (!c) { await self.clients.openWindow(target); return; }
    await c.focus();
    // A window this worker does not control (after a hard reload) cannot be sent anywhere, but it listens (App.tsx).
    try { await c.navigate(target); } catch { c.postMessage({ type: 'OPEN', hash }); }
  })());
});
