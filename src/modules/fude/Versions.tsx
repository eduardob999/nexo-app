import { useEffect, useMemo, useState } from 'react';
import { copyText } from '../../copy';
import { Sheet } from '../../ui/Sheet';
import { flash } from '../../toast';
import { diffWords } from './diff';
import type { FudeDoc } from './documents';
import { listVersions, versionLine, versionSize, type Version } from './versions';
import './versions.css';

export interface VersionsApi {
  watch: (doc: FudeDoc, on: (v: Version[]) => void) => () => void;
  use: (doc: FudeDoc, v: Version) => void;
}

const tokyo = (d: Date | string, o: Intl.DateTimeFormatOptions) => new Date(d).toLocaleString('en-GB', { timeZone: 'Asia/Tokyo', ...o });
const day = (d: Date | string) => tokyo(d, { weekday: 'long', day: 'numeric', month: 'short' }).replace(',', '');
const time = (d: string) => tokyo(d, { hour: '2-digit', minute: '2-digit' });
/** Beyond this the comparison would hold up the phone, and the version is shown without it. */
const MOST = 9_000_000;

/** One version, with what it says differently from the text now. */
function Compared({ v, now }: { v: Version; now: string }) {
  const parts = useMemo(() => {
    const split = /[\u3040-\u30ff]/.test(v.text) ? (s: string) => [...s] : (s: string) => s.match(/\S+\s*/g) ?? [];
    if (split(v.text).length * split(now).length > MOST) return null;
    const out: { t: 'same' | 'ins' | 'del'; s: string }[] = [];
    let at = 0;
    for (const h of diffWords(now, v.text, split)) {
      out.push({ t: 'same', s: v.text.slice(at, h.curStart) }, { t: 'del', s: h.removed }, { t: 'ins', s: h.added });
      at = h.curEnd;
    }
    return [...out, { t: 'same' as const, s: v.text.slice(at) }].filter((p) => p.s);
  }, [v, now]);
  return (
    <div className="ver-text" lang={v.kind === 'ja' ? 'ja' : undefined} tabIndex={0} role="region" aria-label="This version">
      {parts ? parts.map((p, i) => (p.t === 'ins' ? <ins key={i} className="fude-ins">{p.s}</ins> : p.t === 'del' ? <del key={i} className="fude-del">{p.s}</del> : p.s)) : v.text}
    </div>
  );
}

/** `fixed`: the text is put together from his paragraphs, so an earlier one can be copied but not put back whole. */
export function Versions({ doc, api, fixed = false }: { doc: FudeDoc; api: VersionsApi | undefined; fixed?: boolean }) {
  const [open, setOpen] = useState(false);
  if (!api) return null;
  return (
    <>
      <button type="button" className="tool-chip" aria-haspopup="dialog" onClick={() => setOpen(true)}>Earlier versions</button>
      {open ? <VersionsSheet doc={doc} api={api} fixed={fixed} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function VersionsSheet({ doc, api, fixed, onClose }: { doc: FudeDoc; api: VersionsApi; fixed: boolean; onClose: () => void }) {
  const [all, setAll] = useState<Version[] | null>(null);
  const [pick, setPick] = useState<Version | null>(null);
  useEffect(() => api.watch(doc, setAll), [doc.id]);   // eslint-disable-line react-hooks/exhaustive-deps
  const ja = doc.translationDraft ?? '';
  const list = all ? listVersions(all, doc.text, ja) : [];
  const days = [...new Set(list.map((v) => day(v.at)))];
  const two = list.some((v) => v.kind === 'ja') && list.some((v) => v.kind === 'text');
  const name = (v: Version) => (two ? (v.kind === 'ja' ? 'Japanese' : 'English') : '');
  const today = day(new Date());
  const canUse = pick && !(fixed && pick.kind === 'text');
  return (
    <Sheet label="Earlier versions" onClose={onClose}>
      <div className="sheet ver-sheet">
        {pick ? (
          <>
            <header className="ver-head">
              <button type="button" className="ver-back" aria-label="Back to the list" onClick={() => setPick(null)}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 5-7 7 7 7" /></svg></button>
              <h2>{day(pick.at) === today ? 'Today' : day(pick.at)} <span className="num">{time(pick.at)}</span></h2>
            </header>
            <p className="ver-key"><ins className="fude-ins">Only in this version</ins> <del className="fude-del">Only in your text now</del></p>
            <Compared v={pick} now={pick.kind === 'ja' ? ja : doc.text} />
            {canUse ? null : <p className="mut">Your text is put together from your paragraphs, so copy what you need from here.</p>}
            <div className="ver-foot">
              <button type="button" className={canUse ? 'ver-quiet' : 'ver-main'} onClick={() => { void copyText(pick.text).then((ok) => flash(ok ? 'Copied' : 'Could not copy', ok ? 'ok' : 'warn')); }}>Copy</button>
              {canUse ? <button type="button" className="ver-main" onClick={() => { api.use(doc, pick); flash('Earlier version is back. The one you had is in the list', 'ok'); onClose(); }}>Use this version</button> : null}
            </div>
          </>
        ) : (
          <>
            <h2>Earlier versions</h2>
            {all && !list.length ? <p className="mut">None yet. A copy is kept when you start, every ten minutes while you write, and when you leave.</p> : null}
            {all ? null : <p className="mut" role="status">Loading</p>}
            {days.map((d) => (
              <section key={d}>
                <h3>{d === today ? 'Today' : d}</h3>
                <ul className="ver-list">
                  {list.filter((v) => day(v.at) === d).map((v) => (
                    <li key={v.id}><button type="button" onClick={() => setPick(v)}>
                      <b className="num">{time(v.at)}</b><span lang={v.kind === 'ja' ? 'ja' : undefined}>{versionLine(v.text, v.kind === 'ja' ? ja : doc.text)}</span><small className="num">{[name(v), versionSize(v)].filter(Boolean).join(' · ')}</small>
                    </button></li>
                  ))}
                </ul>
              </section>
            ))}
          </>
        )}
      </div>
    </Sheet>
  );
}
