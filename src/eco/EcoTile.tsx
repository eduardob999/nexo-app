import { ECO_APPS } from './contract';
import { ecoLine, type EcoView } from './useEco';
import './hub.css';

/**
 * An app surfaced inside Nexo (DESIGN 4, "Eco tile"): kicker in the app's colour, one line of facts, the due count, Study.
 * The line is derived from the doc and the clock, not the stored headline, so it never disagrees with the number.
 * The whole tile is the link, opened in the same tab (CONTRACT 3.3). Greyed with "as of" when older than 48 h.
 */
export function EcoTile({ v, where }: { v: EcoView; where: 'today' | 'browse' }) {
  return (
    <a className={`eco-tile eco-hub-tile ${where}`} data-app={v.app} data-stale={v.stale ? '' : undefined} href={v.href}
      aria-label={`${v.label} ${v.name}: ${v.due} due${v.stale ? `, as of ${v.asOf}` : ''}`}>
      <span className="eco-hub-text">
        <span className="eco-tile__kicker">{v.name}</span>
        <span className="eco-tile__headline num">{ecoLine(v)}</span>
      </span>
      <span className="eco-hub-side">
        <span className="eco-hub-count"><b className="eco-tile__big">{v.due}</b><small>due</small></span>
        <span className="eco-hub-go">{v.label}</span>
      </span>
    </a>
  );
}

/** A row for an app with no live summary: Kanjiba before its first sync, the portfolio, or GRE (no link). */
export function EcoRow({ app, hint, href }: { app: keyof typeof ECO_APPS; hint: string; href: string }) {
  const body = <span><b>{ECO_APPS[app].name}</b><small>{hint}</small></span>;
  return href
    ? <a className="browse-row eco-hub-row" data-app={app} href={href}>{body}<span className="eco-hub-open" aria-hidden="true">Open</span></a>
    : <div className="browse-row eco-hub-row" data-app={app}>{body}</div>;
}
