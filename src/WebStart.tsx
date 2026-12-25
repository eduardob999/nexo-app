import { useState } from 'react';
import { onAndroid, phoneBrowser } from './phoneweb';
import { hostOf, type StartSite, type WebEvent } from './websession';

/** What a new tab shows: his sites as buttons and where he was last. The list lives on the PC and arrives sealed. */
export function WebStart({ start, send }: { start: { pins: StartSite[]; recent: StartSite[] }; send: (ev: WebEvent) => void }) {
  const [edit, setEdit] = useState(false);
  const [going, setGoing] = useState('');
  const open = (s: StartSite) => { setGoing(s.url); send({ t: 'open', url: s.url }); };
  return (
    <div className="web-home">
      <div className="web-home-in">
        {onAndroid() ? <a className="web-tophone" href={phoneBrowser()}><strong>Phone browser</strong><small>Faster. Pages load in the Nexo Android app.</small></a> : null}
        <div className="web-row"><h2>Your sites</h2>
          {start.pins.length > 0 ? <button type="button" className="chip-btn small web-end" aria-pressed={edit} onClick={() => setEdit(!edit)}>{edit ? 'Done' : 'Edit'}</button> : null}</div>
        {start.pins.length === 0 ? <p className="mut">Open a page, then Tabs, then Add to start page.</p> : null}
        <ul className="web-tiles">{start.pins.map((s) => (
          <li key={s.url}>
            <button type="button" disabled={edit} aria-busy={going === s.url || undefined} onClick={() => open(s)}>
              <SiteIcon site={s} />
              <span>{s.name}</span>
              {s.in ? <small>Signed in</small> : null}
            </button>
            {edit ? <button type="button" className="web-off" aria-label={`Remove ${s.name}`} onClick={() => send({ t: 'unpin', url: s.url })}><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button> : null}
          </li>
        ))}</ul>
        {start.recent.length > 0 && !edit ? (
          <>
            <h2>Last visited</h2>
            <ul className="web-last">{start.recent.map((s) => (
              <li key={s.url}><button type="button" aria-busy={going === s.url || undefined} onClick={() => open(s)}><SiteIcon site={s} /><span>{s.name}<small>{hostOf(s.url)}</small></span></button></li>
            ))}</ul>
          </>
        ) : null}
      </div>
    </div>
  );
}

function SiteIcon({ site }: { site: StartSite }) {
  const [bad, setBad] = useState(false);
  return <i className="web-icon" aria-hidden="true">{site.icon && !bad ? <img src={site.icon} alt="" onError={() => setBad(true)} /> : [...site.name][0]?.toUpperCase()}</i>;
}
