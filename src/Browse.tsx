import { FindButton } from './find/FindButton';
import { useInstall } from './install';
import { sleepOptions, untilLabel } from './sleep';
import { STUDY_PER_DAY, type Settings } from './settings';
import { Secrets } from './Secrets';
import { Notifications } from './Notifications';
import { MODULES } from './modules/registry';
import { useEco, ecoView } from './eco/useEco';
import { EcoRow, EcoTile } from './eco/EcoTile';
import { ClaudeUsage } from './ClaudeUsage';
import type { UsageDoc } from './claudeUsage';

interface Props { uid?: string; usage?: UsageDoc | null | undefined; nexoCount: number; draftCount: number; settings: Settings; onSettings: (s: Settings) => void; onSleep?: (until: Date) => void }

const ITEMS = [
  { id: 'nexo', label: 'Nexo', hint: 'What the assistant is working on', href: '#/nexo' },
  { id: 'notes', label: 'Notes', hint: 'Things worth keeping', href: '#/notes' },
  { id: 'sleep', label: 'Sleep', hint: 'Nights, averages and tonight\'s plan', href: '#/sleep' },
  { id: 'trips', label: 'Trips', hint: 'Tickets for the trips ahead', href: '#/trips' },
  { id: 'shelf', label: 'Shelf', hint: 'Resources, done cards and closed threads', href: '#/shelf' },
] as const;

/** Todoist's Browse: everything that is not an hourly decision, one tap away. */
export function Browse({ uid, usage, nexoCount, draftCount, settings, onSettings, onSleep }: Props) {
  const { state: installState, install } = useInstall();
  const { docs, now } = useEco(uid);
  const inside = MODULES.filter((m) => !m.external);
  const apps = MODULES.filter((m) => m.external);
  return (
    <main className="screen">
      <header className="top"><div><span className="kicker">EVERYTHING ELSE</span><h1>Browse</h1></div><FindButton /></header>
      {/* First thing on Browse, one tap from the tab bar: he checks it often (nmxr6xn79zh8). Browse exists only in the
          owner app, so a guest never sees it. */}
      <div id="browse-usage"><ClaudeUsage uid={uid} initial={usage} /></div>
      <ul className="browse panel">
        {[...ITEMS, ...inside.map((m) => ({ id: m.id, label: m.name, hint: m.hint, href: `#/${m.route}` }))].map((i) => (
          <li key={i.id}>
            <a className="browse-row" href={i.href}><span><b>{i.label}</b><small>{i.hint}</small></span>{i.id === 'nexo' && nexoCount > 0 ? <i className="badge flat">{nexoCount}</i> : null}</a>
          </li>
        ))}
      </ul>
      <h2 className="group-title">Apps</h2>
      {apps.map((m) => {
        const x = m.external!;
        const doc = x.app === 'kanjiba' || x.app === 'gre' || x.app === 'jlpt' ? docs[x.app] : undefined;
        return doc ? <EcoTile key={m.id} v={ecoView(doc, now)} where="browse" /> : null;
      })}
      <ul className="browse panel eco-apps">
        {apps.filter((m) => { const a = m.external!.app; return !((a === 'kanjiba' || a === 'gre' || a === 'jlpt') && docs[a]); }).map((m) => (
          <li key={m.id}><EcoRow app={m.external!.app} hint={m.hint} href={m.external!.href} /></li>
        ))}
      </ul>
      {installState !== 'installed' ? (
        <>
          <h2 className="group-title">Install</h2>
          <div className="panel settings">
            <div className="setting install">
              {installState === 'ready' ? (
                <>
                  <span>Put Nexo on your home screen</span>
                  <button className="copy-main" onClick={() => { void install(); }}>Install app</button>
                </>
              ) : installState === 'ios' ? (
                <span>Tap the Share button in Safari, then <b>Add to Home Screen</b>.</span>
              ) : (
                <span>Open your browser's menu and choose <b>Install app</b> or <b>Add to Home screen</b>.</span>
              )}
            </div>
          </div>
        </>
      ) : null}
      {onSleep ? (
        <div id="browse-pause">
          <h2 className="group-title">Pause Nexo</h2>
          <div className="panel settings">
            <div className="sleep-opts">
              {sleepOptions(new Date()).map((o) => (
                <button key={o.label} className="chip-btn" onClick={() => onSleep(o.until)}>
                  {o.label}<small>until {untilLabel(o.until, new Date())}</small>
                </button>
              ))}
            </div>
            <p className="notice">While paused it makes no calls at all, so it costs nothing. Mail checks and the nightly check-in are skipped, not queued.</p>
          </div>
        </div>
      ) : null}
      {uid ? <div id="browse-notifications"><Notifications uid={uid} /></div> : null}
      {uid ? <div id="browse-secrets"><Secrets uid={uid} /></div> : null}
      <h2 className="group-title">Display</h2>
      <div className="panel settings" id="browse-settings">
        <div className="setting"><span>Theme</span>
          <div className="seg" role="group" aria-label="Theme">
            {(['auto', 'light', 'dark'] as const).map((t) => (
              <button key={t} aria-pressed={settings.theme === t} onClick={() => onSettings({ ...settings, theme: t })}>{t}</button>
            ))}
          </div>
        </div>
        <div className="setting"><span>Compact rows</span>
          <button className={`switch ${settings.compact ? 'on' : ''}`} role="switch" aria-checked={settings.compact} aria-label="Compact rows"
            onClick={() => onSettings({ ...settings, compact: !settings.compact })} />
        </div>
        <div className="setting"><span>Sky</span>
          <div className="seg" role="group" aria-label="Live background">
            {(['off', 'subtle', 'full'] as const).map((t) => (
              <button key={t} aria-pressed={settings.sky === t} onClick={() => onSettings({ ...settings, sky: t })}>{t}</button>
            ))}
          </div>
        </div>
        <div className="setting"><span>Open on</span>
          <div className="seg" role="group" aria-label="Start screen">
            {(['today', 'upcoming'] as const).map((t) => (
              <button key={t} aria-pressed={settings.start === t} onClick={() => onSettings({ ...settings, start: t })}>{t}</button>
            ))}
          </div>
        </div>
        <div className="setting"><span>Study min</span>
          <div className="seg" role="group" aria-label="Study minutes per day">
            {STUDY_PER_DAY.map((m) => (
              <button key={m} aria-pressed={settings.study === m} onClick={() => onSettings({ ...settings, study: m })}>{m}</button>
            ))}
          </div>
        </div>
      </div>
      <p className="notice">{draftCount} draft{draftCount === 1 ? '' : 's'} waiting in Drafts.</p>
    </main>
  );
}
