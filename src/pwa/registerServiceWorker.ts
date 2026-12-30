/**
 * Registers the app-shell service worker.
 *
 * Production only, on purpose: a worker that caches assets fights the dev
 * server's hot reload and hands you yesterday's bundle while you are editing.
 */
/** Called when a new version is installed and waiting for permission to take over. */
export type UpdateListener = (apply: () => void) => void;

let notifyUpdate: UpdateListener | null = null;
let pendingWorker: ServiceWorker | null = null;

/**
 * Registers interest in updates.
 *
 * If one is already waiting when the listener arrives — which happens whenever
 * the update installs before React has mounted — it fires immediately rather
 * than being missed.
 */
export function onServiceWorkerUpdate(listener: UpdateListener): () => void {
  notifyUpdate = listener;
  if (pendingWorker) listener(applyUpdate);
  return () => {
    notifyUpdate = null;
  };
}

/** Tells the waiting worker to take over. The reload follows from it. */
function applyUpdate(): void {
  pendingWorker?.postMessage({ type: 'SKIP_WAITING' });
}

/**
 * Reload after a crash. Pages open from the saved copy, so a plain reload would bring the same broken version back:
 * when a newer one is waiting, it takes over first and the reload follows from that.
 */
export async function reloadToNewest(): Promise<void> {
  const waiting = await navigator.serviceWorker?.getRegistration().then((r) => r?.waiting, () => null);
  if (!waiting) { location.reload(); return; }
  waiting.postMessage({ type: 'SKIP_WAITING' });
  window.setTimeout(() => location.reload(), 2000);
}

/** Just launched and not typing: a reload loses nothing. */
export function justOpened(): boolean {
  return performance.now() < 15_000 && !(document.activeElement?.matches('input, textarea') ?? false);
}

function announce(worker: ServiceWorker | null): void {
  if (!worker) return;
  pendingWorker = worker;
  notifyUpdate?.(applyUpdate);
}

/**
 * An update installs whole or not at all, so one cut off by a lost signal has to be asked for again: after a minute, then
 * two, then four, and on coming back online. What had arrived is kept, so each try downloads only the rest.
 */
const AGAIN = 60_000;

async function start(workerUrl: URL): Promise<void> {
  let registration: ServiceWorkerRegistration | null = null;
  let failures = 0;

  const check = async (): Promise<void> => {
    try {
      // A first install that failed leaves no registration to update, so it is made again.
      if (!registration || !(registration.active ?? registration.waiting ?? registration.installing)) {
        const fresh = await navigator.serviceWorker.register(workerUrl, { updateViaCache: 'none' });
        if (fresh !== registration) { registration = fresh; watch(fresh); }
        // Registering again asks for nothing when the worker is known, and the browser's own check can come much later.
        if (fresh.active && !fresh.installing) await fresh.update();
      } else await registration.update();
    } catch (error) { console.warn('[pwa] Could not look for a new version.', error); }
  };

  const follow = (worker: ServiceWorker | null): void => {
    if (!worker) return;
    const step = (): void => {
      if (worker.state === 'installed') {
        failures = 0;
        worker.removeEventListener('statechange', step);
        // `installed` with a controller present means an *update* rather
        // than a first install: the old version is still running the page.
        if (navigator.serviceWorker.controller) announce(worker);
      } else if (worker.state === 'redundant') {
        worker.removeEventListener('statechange', step);
        if (++failures <= 3) window.setTimeout(() => void check(), AGAIN * 2 ** (failures - 1));
      }
    };
    worker.addEventListener('statechange', step);
    step();
  };

  const watch = (r: ServiceWorkerRegistration): void => {
    console.info('[pwa] Service worker registered for', r.scope);
    // Already waiting: the update installed on a previous visit, or before this listener existed.
    if (r.waiting && navigator.serviceWorker.controller) announce(r.waiting);
    r.addEventListener('updatefound', () => follow(r.installing));
    follow(r.installing);
  };

  await check();

  // An installed app is rarely reloaded, so look for a new version whenever it comes back to the screen.
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void check(); });
  window.addEventListener('online', () => void check());
  // A window that is never hidden would never look again, so also look once an hour.
  window.setInterval(() => void check(), 3_600_000);
}

export function registerServiceWorker(): void {
  if (!import.meta.env.PROD) return;

  if (!('serviceWorker' in navigator)) {
    console.info('[pwa] This browser has no service worker support; offline shell disabled.');
    return;
  }

  window.addEventListener('load', () => {
    // BASE_URL is Vite's build-time base ('./' by default), which resolves to
    // the right sub-path on GitHub Pages without hardcoding the repo name.
    const workerUrl = new URL('service-worker.js', new URL(import.meta.env.BASE_URL, location.href));

    void start(workerUrl);
  });

  // Reload only when a worker *replaces* another one — that is the case where
  // the running JS no longer matches the assets being served. On a first visit
  // the worker claims an uncontrolled page, which is also a controllerchange
  // but has nothing to reconcile: reloading there is a free page flash on
  // someone's very first launch.
  // Tracked across changes rather than sampled once at startup: on a first
  // visit there is no controller *yet*, so a flag captured here would suppress
  // every later swap as well — including the one the user just asked for.
  let controller = navigator.serviceWorker.controller;
  let reloading = false;

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    const replaced = controller !== null;
    controller = navigator.serviceWorker.controller;

    // No previous controller means this is the first claim, which has nothing
    // to reconcile — reloading there is a free page flash on a first launch.
    if (reloading || !replaced) return;
    reloading = true;
    location.reload();
  });
}
