import { jaRuns } from './eco/ja';
import { linkify } from './linkify';
import { isWebTab, openInWeb, opensInWeb } from './openinweb';

/** Japanese runs carry lang="ja", so kanji take Japanese glyph forms inside English text. */
function Marked({ text }: { text: string }) {
  const runs = jaRuns(text);
  if (runs.length === 1 && !runs[0]!.ja) return <>{text}</>;
  return <>{runs.map((r, i) => (r.ja ? <span key={i} lang="ja">{r.text}</span> : r.text))}</>;
}

/** Text with its https links made clickable. Ordinary pages open in the Web tab, app links outside, with no referrer. */
export function Linkified({ text }: { text: string }) {
  return (
    <>
      {linkify(text).map((s, i) => (s.kind === 'link' && isWebTab(s.href)
        ? <a key={i} className="join-link" href="#/web">Open Web tab</a>
        : s.kind === 'link'
        ? <a key={i} href={s.href} target="_blank" rel="noopener noreferrer" onClick={(e) => { if (opensInWeb(s.href)) { e.preventDefault(); openInWeb(s.href); } }}><Marked text={s.text} /></a>
        : <span key={i}><Marked text={s.text} /></span>))}
    </>
  );
}
