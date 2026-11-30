import { initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';
import {
  disableNetwork,
  enableNetwork,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';
import { firebaseConfig, isFirebaseConfigured } from './firebaseConfig';

export { isFirebaseConfigured };

/**
 * Stand-in used when the real config is missing.
 *
 * `getAuth()` throws `auth/invalid-api-key` on a blank key, and it runs at
 * module scope — so the throw happens while this file is still being imported,
 * before `App` gets a chance to check `isFirebaseConfigured` and render the
 * setup card. The result is a blank page with a stack trace in the console
 * rather than an explanation. Handing the SDK something syntactically valid
 * keeps the app alive long enough to say what is wrong.
 */
const NOT_CONFIGURED = {
  apiKey: 'not-configured',
  authDomain: 'not-configured.firebaseapp.com',
  projectId: 'not-configured',
  appId: 'not-configured',
};

export const app: FirebaseApp = initializeApp(
  isFirebaseConfigured ? firebaseConfig : NOT_CONFIGURED,
);

export const auth: Auth = getAuth(app);

/**
 * Offline persistence.
 *
 * The older `enableIndexedDbPersistence(db)` call is deprecated in the modular
 * SDK and is documented for removal in a future major version. `localCache` is
 * its supported replacement and does the same thing — an IndexedDB-backed cache
 * that serves reads offline and queues writes until the network returns.
 *
 * `persistentMultipleTabManager()` is the reason to prefer it: the deprecated
 * call fails with `failed-precondition` as soon as the app is open in a second
 * tab, leaving that tab with no persistence at all. The multi-tab manager
 * shares one IndexedDB cache across every open tab instead, so there is no
 * conflict to recover from.
 *
 * Persistence can still be unavailable — private browsing modes and browsers
 * without IndexedDB will reject it — so we fall back to an in-memory cache
 * rather than leaving the app unusable. `persistenceStatus` lets the UI say
 * which mode it ended up in.
 */
export type PersistenceStatus = 'persistent' | 'memory-only';

let resolvedPersistence: PersistenceStatus = 'persistent';

function createFirestore(): Firestore {
  try {
    return initializeFirestore(app, {
      localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
      // Some mobile networks and browsers block the streaming channel, which leaves the app
      // on saved data forever. The SDK detects that and switches to long polling.
      experimentalAutoDetectLongPolling: true,
    });
  } catch (error) {
    resolvedPersistence = 'memory-only';
    console.warn(
      '[firestore] Offline persistence is unavailable, falling back to an in-memory cache. ' +
        'Practice data will not survive a reload. This usually means the browser blocks ' +
        'IndexedDB (private browsing) or does not support it.',
      error,
    );
    return initializeFirestore(app, { experimentalAutoDetectLongPolling: true });
  }
}

export const db: Firestore = createFirestore();

let paused = false;

/** Close the connection while the app is in the background (idle.ts). Reads stay on the local copy and writes queue. */
export function pauseNetwork(): void {
  paused = true;
  void disableNetwork(db).catch(() => {});
}

export function resumeNetwork(): void {
  paused = false;
  void enableNetwork(db).catch(() => {});
}

/** Drop and reopen the network connection. A listener that resumed from the background can sit on the cached copy for minutes. */
export async function reconnect(): Promise<void> {
  if (paused) return;
  await disableNetwork(db);
  await enableNetwork(db);
}

export const persistenceStatus: PersistenceStatus = resolvedPersistence;
