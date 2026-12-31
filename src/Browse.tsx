import { useState } from 'react';
import { FindBox } from './find/FindButton';
import { useInstall } from './install';
import { ANDROID_SETUP, useAndroidState } from './androidapp';
import { sleepOptions, untilLabel } from './sleep';
import { STUDY_PER_DAY, type Settings } from './settings';
import { Diag } from './Diag';
import { Secrets } from './Secrets';
import { Notifications } from './Notifications';
import { MODULES } from './modules/registry';
import { useEco } from './eco/useEco';
import { browseTiles, loadUses, noteUse, tilesOf, TILE_GROUPS } from './browseTiles';
import { lastSeen, unseen, WHATS_NEW } from './whatsnew';
import { Glyph } from './find/Glyph';
import type { Card } from './types';
import './browse.css';
import { useWide } from './desk/wide';
import { ClaudeUsage } from './ClaudeUsage';
import type { UsageDoc } from './claudeUsage';

interface Props { uid?: string; usage?: UsageDoc | null | undefined; cards?: readonly Card[]; memos?: number; settings: Settings; onSettings: (s: Settings) => void; onSleep?: (until: Date) => void }

/** Todoist's Browse: everything that is not an hourly decision, one tap away. */
export function Browse({ uid, usage, cards = [], memos = 0, settings, onSettings, onSleep }: Props) {
  const { state: installState, install } = useInstall();
  const android = useAndroidState();
  const wide = useWide();
  const { docs, now } = useEco(uid);
  const [uses] = useState(() => (uid ? loadUses(uid) : {}));   // read once, so nothing moves while he looks at it
  const [fresh] = useState(() => (uid ? unseen(WHATS_NEW, lastSeen(uid)) : 0));
  const tiles = browseTiles({
    fresh, cards, memos, docs, now,
    extra: MODULES.filter((m) => !m.external && m.id !== 'fude' && m.id !== 'kaji'),
    apps: MODULES.filter((m) => m.external).map((m) => ({ id: m.id, name: m.name, hint: m.hint, app: m.external!.app, href: m.external!.href })),
  });
  return (
    <main className="screen">
      <header className="top"><div><span className="kicker">EVERYTHING ELSE</span><h1>Browse</h1></div></header>
      <FindBox />
      {/* First thing on Browse, one tap from the tab bar: he checks it often (nmxr6xn79zh8). Browse exists only in the
          owner app, so a guest never sees it. */}
      <div id="browse-usage"><ClaudeUsage uid={uid} initial={usage} /></div>
      {TILE_GROUPS.map((g) => {
        const list = tilesOf(tiles, g.id, uses);
        const quiet = g.id === 'records' || g.id === 'settings';
        return list.length === 0 ? null : (
          <section key={g.id} aria-labelledby={`tiles-${g.id}`}>
            <h2 className="group-title" id={`tiles-${g.id}`}>{g.label}</h2>
            <ul className={`tiles${quiet ? ' quiet' : ''}${g.id === 'settings' ? ' one' : ''}`}>
              {list.map((t) => (
                <li key={t.id}>
                  <a className={`tile tile-${g.id}`} href={t.href} data-app={t.app} data-stale={t.stale ? '' : undefined} onClick={() => { if (uid) noteUse(uid, t.id); }}
                    aria-label={`${t.label}${t.count ? `, ${t.count} ${t.unit ?? ''}` : ''}${t.hint ? `. ${t.hint}` : ''}`}>
                    <span className="tile-icon"><Glyph name={t.icon} size={22} /></span>
                    <span className="tile-text"><b>{t.label}</b>{t.hint ? <small>{t.hint}</small> : null}</span>
                    {t.count ? <span className="tile-count">{t.count}</span> : null}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {android !== 'none' ? (
        <>
          <h2 className="group-title">{android === 'get' ? 'Android app' : 'This phone'}</h2>
          <div className="panel settings">
            {android === 'get' ? <div className="setting install"><span>Nexo as an app, with widgets, alarms and the side button</span><a className="copy-main" href="./install.html">Get the app</a></div> : null}
            {android === 'update' ? <div className="setting install"><span>A newer Nexo app is ready</span><a className="copy-main" href="./install.html">Update</a></div> : null}
            {android !== 'get' ? <div className="setting"><span>Widgets, alarms and side button</span><a className="chip-btn small" href={ANDROID_SETUP}>Phone settings</a></div> : null}
          </div>
        </>
      ) : installState !== 'installed' ? (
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
      <Diag />
    </main>
  );
}
