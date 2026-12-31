import { useState } from 'react';
import { FindBox } from './find/FindButton';
import { MODULES } from './modules/registry';
import { useEco } from './eco/useEco';
import { browseTiles, loadUses, noteUse, tilesOf, TILE_GROUPS } from './browseTiles';
import { lastSeen, unseen, WHATS_NEW } from './whatsnew';
import { Glyph } from './find/Glyph';
import type { Card } from './types';
import './browse.css';
import { ClaudeUsage } from './ClaudeUsage';
import type { UsageDoc } from './claudeUsage';

interface Props { uid?: string; usage?: UsageDoc | null | undefined; cards?: readonly Card[]; memos?: number }

/** Every place in the app, and the search. What can be set is on its own screen (SettingsScreen). */
export function Browse({ uid, usage, cards = [], memos = 0 }: Props) {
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
    </main>
  );
}
