import { useEffect, useState } from 'react';
import { ConfirmButton } from './ConfirmButton';
import './live.css';
import { removePending, sendPending, startPendingWatch, watchPending, type PendingState } from './pending';
import { flash } from './toast';

/**
 * Files that have not reached their card yet. They are kept on the phone, so this is a reassurance and a retry
 * button, not an error: nothing is lost while it shows. It is the only place a Google window is opened for
 * them (and only when his PC cannot save them), from the tap on "Finish now", because that is the one moment the phone allows it.
 */
let lead: symbol | null = null;

export function PendingUploads() {
  const [s, setS] = useState<PendingState>({ count: 0, busy: false, error: '', needsTap: false });
  // Mounted by the Nexo shell and by screens that can queue (Fude, guest Money); only the first one shows and retries.
  const [me] = useState(() => Symbol('pending'));
  const [isLead, setLead] = useState(false);
  useEffect(() => {
    if (lead) return undefined;
    lead = me;
    setLead(true);
    return () => { if (lead === me) lead = null; };
  }, [me]);
  useEffect(() => (isLead ? watchPending(setS) : undefined), [isLead]);
  useEffect(() => (isLead ? startPendingWatch() : undefined), [isLead]);
  if (!isLead) return null;
  return <PendingBar s={s} onFinish={() => { void sendPending(true, s.pc === true).then((r) => { if (r.waiting === 0) flash('Sent'); }); }} onRemove={(id) => { void removePending(id).then(() => flash('File removed')); }} />;
}

export function PendingBar({ s, onFinish, onRemove }: { s: PendingState; onFinish: () => void; onRemove?: (id: string) => void }) {
  if (s.count === 0) return null;
  const n = `${s.count} file${s.count > 1 ? 's' : ''}`;
  return (
    <div className="pending-bar" role="status">
      <div>
        <strong>{s.busy ? `Sending ${n}` : `${n} saved on this phone, not sent yet`}</strong>
        <span>{s.error ? s.error : s.needsTap ? 'Google needs one tap to send them. A blank page may flash for a second; it closes by itself.' : 'They will go as soon as there is a connection.'}</span>
      </div>
      <button className="chip-btn small" disabled={s.busy} onClick={onFinish}>Finish now</button>
      {onRemove && s.stuck?.length ? (
        <ul className="pending-stuck">
          {s.stuck.map((f) => <li key={f.id}><span>{f.name} was refused each time.{f.inDrive ? ' It is in your Drive.' : ''}</span><ConfirmButton label="Remove" armedLabel="Tap again" ariaLabel={`Remove ${f.name}`} onConfirm={() => onRemove(f.id)} /></li>)}
        </ul>
      ) : null}
    </div>
  );
}
