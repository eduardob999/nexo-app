import { useInstall } from './install';
import { ANDROID_SETUP, ANDROID_UPDATE, androidCode, useAndroidState } from './androidapp';
import { sleepOptions, untilLabel } from './sleep';
import { STUDY_PER_DAY, type Settings } from './settings';
import { Diag } from './Diag';
import { FindButton } from './find/FindButton';
import { Secrets } from './Secrets';
import { Notifications } from './Notifications';
import { useWide } from './desk/wide';
import './browse.css';

interface Props { uid?: string; settings: Settings; onSettings: (s: Settings) => void; onSleep?: (until: Date) => void }

/** Everything that can be set. Each part has an address: `#/settings/<part>`, and the old `#/browse/<part>`. */
export function SettingsScreen({ uid, settings, onSettings, onSleep }: Props) {
  const { state: installState, install } = useInstall();
  const android = useAndroidState();
  const wide = useWide();
  return (
    <main className="screen">
      <header className="top"><div><span className="kicker">NEXO</span><h1>Settings</h1></div><FindButton /></header>
      <h2 className="group-title" id="settings-display">Display</h2>
      <div className="panel settings">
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
        {wide ? (
          <div className="setting"><span>Cards open</span>
            <div className="seg" role="group" aria-label="Where a card opens at this computer">
              <button aria-pressed={settings.desk === 'one'} onClick={() => onSettings({ ...settings, desk: 'one' })}>full page</button>
              <button aria-pressed={settings.desk === 'two'} onClick={() => onSettings({ ...settings, desk: 'two' })}>beside list</button>
            </div>
          </div>
        ) : null}
        <div className="setting"><span>Study min</span>
          <div className="seg" role="group" aria-label="Study minutes per day">
            {STUDY_PER_DAY.map((m) => (
              <button key={m} aria-pressed={settings.study === m} onClick={() => onSettings({ ...settings, study: m })}>{m}</button>
            ))}
          </div>
        </div>
      </div>
      {uid ? <div id="settings-notifications"><Notifications uid={uid} /></div> : null}
      {onSleep ? (
        <div id="settings-pause">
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
      {android !== 'none' ? (
        <div id="settings-install">
          <h2 className="group-title">{android === 'get' ? 'Android app' : 'This phone'}</h2>
          <div className="panel settings">
            {android === 'get' ? <div className="setting install"><span>Nexo as an app, with widgets, alarms and the side button</span><a className="copy-main" href="./install.html">Get the app</a></div> : null}
            {android === 'update' ? <div className="setting install"><span>Nexo 1.{androidCode()} is installed and a newer one is ready</span><a className="copy-main" href={ANDROID_UPDATE}>Update now</a></div> : null}
            {android === 'current' ? <div className="setting"><span>Nexo 1.{androidCode()} is installed</span><a className="chip-btn small" href={ANDROID_UPDATE}>Update now</a></div> : null}
            {android !== 'get' ? <div className="setting"><span>Widgets, alarms and side button</span><a className="chip-btn small" href={ANDROID_SETUP}>Phone settings</a></div> : null}
          </div>
        </div>
      ) : installState !== 'installed' ? (
        <div id="settings-install">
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
        </div>
      ) : null}
      {uid ? <div id="settings-secrets"><Secrets uid={uid} /></div> : null}
      <div id="settings-version"><Diag /></div>
    </main>
  );
}
