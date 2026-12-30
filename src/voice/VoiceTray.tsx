import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { stamp } from '../stamp';
import { flash } from '../toast';
import { clockText, moving, noteLine, openNotes, type VoiceNote } from './core';
import type { Take } from './recorder';
import { closeVoice, deleteVoice, dropKept, keptTakes, retryVoice, sendVoice, voiceSound, watchVoice } from './store';
import { setVoiceOpen, VOICE_EVENT } from './flag';

interface ViewProps {
  notes: VoiceNote[];
  kept: Take[];
  now: number;
  online: boolean;
  onEdit: (n: VoiceNote) => void;
  onRetry: (n: VoiceNote) => void;
  onDelete: (n: VoiceNote) => void;
  onClose: (n: VoiceNote) => void;
  onListen: (n: VoiceNote) => void;
  onSendKept: (t: Take) => void;
  onDropKept: (t: Take) => void;
}

/** The notes under way, at the top of whichever screen he is on. */
export function VoiceTrayView({ notes, kept, now, online, onEdit, onRetry, onDelete, onClose, onListen, onSendKept, onDropKept }: ViewProps) {
  if (kept.length === 0 && notes.length === 0) return null;
  return (
    <section className="vx-tray" aria-label="Voice notes">
      {kept.slice(0, 3).map((t) => (
        <article key={t.at ?? 0} className="vx-note">
          <p><b>Voice note <span className="num">{clockText(t.ms)}</span></b> {t.at ? `${stamp(new Date(t.at).toISOString(), new Date(now))}. ` : ''}It was stopped before you sent it.</p>
          <div className="vx-acts"><button type="button" className="chip-btn primary" onClick={() => onSendKept(t)}>Send it</button><button type="button" className="chip-btn" onClick={() => onDropKept(t)}>Delete</button></div>
        </article>
      ))}
      {notes.slice(0, 4).map((n) => (
        <article key={n.id} className={`vx-note ${n.status}`}>
          {n.status === 'done' ? (
            <>
              <p className="vx-kick">{n.kind === 'reply' ? 'Your reply, as heard' : 'New card, as heard'}</p>
              <p className="vx-text">{n.text}</p>
              <div className="vx-acts">
                <button type="button" className="chip-btn" onClick={() => onEdit(n)}>Edit</button>
                <a className="chip-btn link" href={`#/card/${encodeURIComponent(n.cardId)}`} onClick={() => onClose(n)}>Open the card</a>
                <button type="button" className="chip-btn primary" onClick={() => onClose(n)}>OK</button>
              </div>
            </>
          ) : (
            <>
              <p role="status"><b>Voice note <span className="num">{clockText(n.seconds * 1000)}</span></b> {noteLine(n, now, online)}</p>
              {n.status === 'error' ? (
                <div className="vx-acts"><button type="button" className="chip-btn primary" onClick={() => onRetry(n)}>Try again</button><button type="button" className="chip-btn" onClick={() => onListen(n)}>Listen</button><button type="button" className="chip-btn" onClick={() => onDelete(n)}>Delete</button></div>
              ) : moving(n, now, online) ? <span className="vx-run" aria-hidden="true" /> : null}
            </>
          )}
        </article>
      ))}
    </section>
  );
}

export function VoiceTray({ uid, onEdit, onEmpty }: { uid: string; onEdit: (n: VoiceNote) => void; onEmpty: () => void }) {
  const [list, setList] = useState<VoiceNote[] | null>(null);
  const [kept, setKept] = useState<Take[] | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const sending = useRef(new Set<number>());
  useEffect(() => watchVoice(uid, setList, (e) => console.warn('[voice]', e)), [uid]);
  const look = useCallback(() => { void keptTakes().then(setKept); }, []);
  useEffect(() => { look(); window.addEventListener(VOICE_EVENT, look); return () => window.removeEventListener(VOICE_EVENT, look); }, [look]);
  const notes = useMemo(() => openNotes(list ?? [], now), [list, now]);
  // One that has been on show long enough is put away, so the app stops asking about it.
  const spent = useRef(new Set<string>());
  useEffect(() => { for (const n of list ?? []) if (n.status === 'done' && !notes.includes(n) && !spent.current.has(n.id)) { spent.current.add(n.id); void closeVoice(uid, n.id).catch(() => {}); } }, [uid, list, notes]);
  const waiting = notes.some((n) => n.status !== 'error');
  useEffect(() => { if (!waiting) return undefined; const t = window.setInterval(() => setNow(Date.now()), 15_000); return () => window.clearInterval(t); }, [waiting]);
  const empty = list !== null && kept?.length === 0 && notes.length === 0;
  useEffect(() => {
    if (!empty) return undefined;
    // A note just being written may not be in the first answer yet.
    const t = window.setTimeout(() => { setVoiceOpen(false); onEmpty(); }, 3000);
    return () => window.clearTimeout(t);
  }, [empty, onEmpty]);
  const bad = () => flash('That did not go through. Try again.', 'warn');
  return (
    <VoiceTrayView notes={notes} kept={kept ?? []} now={now} online={navigator.onLine} onEdit={onEdit}
      onRetry={(n) => { void retryVoice(uid, n).catch(bad); }} onDelete={(n) => { void deleteVoice(uid, n).catch(bad); }} onClose={(n) => { void closeVoice(uid, n.id).catch(bad); }}
      onListen={(n) => { void voiceSound(uid, n).then((b) => { const a = new Audio(URL.createObjectURL(b)); a.onended = () => URL.revokeObjectURL(a.src); return a.play(); }).catch(() => flash('The sound could not be played', 'warn')); }}
      onSendKept={(t) => { const k = t.at ?? 0; if (sending.current.has(k)) return; sending.current.add(k); void sendVoice(uid, t, null, {}, bad).then(() => dropKept(t)).catch(bad).finally(() => { sending.current.delete(k); }); }}
      onDropKept={(t) => { void dropKept(t); }} />
  );
}
