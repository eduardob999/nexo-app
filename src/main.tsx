import { Component, lazy, StrictMode, Suspense, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { isFirebaseConfigured, pauseNetwork, resumeNetwork } from './firebase';
import { pauseWhenHidden } from './idle';
import { plainFailure } from './failure';
import { noteFault, watchFaults } from './eco/faults';
import { captureInstallPrompt } from './install';
import { noteAndroidApp } from './androidapp';
import { ensureBaseline } from './seen';
import { registerServiceWorker, reloadToNewest } from './pwa/registerServiceWorker';
import { startQuick } from './quick';
import { watchKeyboard } from './viewport';
import '@fontsource/instrument-sans/latin-400.css';
import '@fontsource/instrument-sans/latin-600.css';
import '@fontsource/instrument-sans/latin-700.css';
import '@fontsource/dm-mono/latin-400.css';
import '@fontsource/dm-mono/latin-500.css';
import './styles.css';
import './ui/swipe.css';
import './replybar.css';

watchFaults('nexo');

// Before the first render, so a field focused on load (the Add sheet) is measured from the start.
watchKeyboard();
// Before the first render too: the app reads its first screen from the address.
const quick = startQuick();

const container = document.getElementById('root');
if (!container) throw new Error('No #root element found in index.html.');

// Compile-time constant, so the harness and its fixtures vanish from a production build.
if (quick) document.documentElement.classList.add('quick');
const previewing = import.meta.env.DEV && window.location.hash.startsWith('#/preview');
// Imported lazily: a static import made every screen the harness renders part of the production entry chunk.
const PreviewApp = import.meta.env.DEV ? lazy(() => import('./preview/PreviewApp').then((m) => ({ default: m.PreviewApp }))) : null;

/**
 * A screen that throws used to show "This screen failed: Firebase: Error (auth/...)" or a blank page, which reads
 * as if his data were gone. Say what is true: nothing is lost, files wait on the phone, and one tap reloads.
 * The technical text stays available under "Details" for when it is needed.
 */
class Guard extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error) { noteFault(error, 'crash'); }
  componentDidUpdate() { /* a new hash means a new screen, so try again */ }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <main className="screen center">
        <p className="notice"><strong>{plainFailure(this.state.error.message)}</strong><br />Your cards, replies and any photos waiting to upload are safe on this phone.</p>
        <button type="button" className="chip-btn" onClick={() => { window.location.hash = '#/'; void reloadToNewest(); }}>Reload</button>
        <details className="fail-details"><summary>Details</summary><code>{this.state.error.message}</code></details>
      </main>
    );
  }
}

// A failed background promise (a lapsed Google token, a dropped connection) must not take a screen down.
window.addEventListener('unhandledrejection', (e) => { console.warn('[unhandled]', e.reason); e.preventDefault(); });

createRoot(container).render(<StrictMode><Guard>{previewing && PreviewApp ? <Suspense fallback={null}><PreviewApp /></Suspense> : <App />}</Guard></StrictMode>);

ensureBaseline();
noteAndroidApp();
captureInstallPrompt();
registerServiceWorker();
if (isFirebaseConfigured && !previewing) {
  pauseWhenHidden(pauseNetwork, () => { resumeNetwork(); window.dispatchEvent(new Event('nexo:resume')); });
}
