import { useEffect, useState } from 'react';
import { usageView, watchClaudeUsage, type UsageDoc } from './claudeUsage';

/** Two bars, percent used and when each resets, plus how old the numbers are. Owner app only: Browse is not in the guest app. */
export function ClaudeUsage({ uid, initial }: { uid?: string | undefined; initial?: UsageDoc | null | undefined }) {
  const [d, setD] = useState<UsageDoc | null>(initial ?? null);
  const [now, setNow] = useState(() => new Date());
  // `initial` is the preview harness's fixture: with one, nothing listens to Firestore.
  useEffect(() => (uid && initial === undefined ? watchClaudeUsage(uid, setD) : undefined), [uid, initial]);
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 60_000); return () => clearInterval(t); }, []);
  const v = usageView(d, now);
  return (
    <>
      <div className="panel usage" role="group" aria-label="Claude usage">
        {!v || v.bars.length === 0 ? <p className="notice">No numbers yet. The sync service reads them every five minutes.</p> : v.bars.map((b) => (
          <div key={b.label} className="usage-row">
            <div className="usage-head"><b>{b.label.startsWith('5') ? 'Claude, 5 h' : 'Claude, week'}</b><span className="usage-pct">{b.pct}%</span></div>
            <div className="usage-track" role="progressbar" aria-label={b.label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={b.pct}>
              <i className={`usage-fill ${b.level}`} style={{ width: `${b.width}%` }} />
            </div>
            {b.resets ? <small className="usage-reset">{b.resets}</small> : null}
          </div>
        ))}
        {v ? <p className={`usage-asof${v.stale ? ' stale' : ''}`}>{v.asOf}{v.stale && v.error ? `. Last read failed (${v.error})` : ''}</p> : null}
      </div>
    </>
  );
}
