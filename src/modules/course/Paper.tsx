import { useEffect, useRef, useState } from 'react';
import type { Verdict } from './View';

/** One photographed answer, as kept in users/{uid}/courseAnswers. The PC helper (PM/relaunch/fude.py) fills `check`. */
export interface Attempt {
  id: string;
  at: number;
  thumb?: string;
  viewUrl?: string;
  check?: { status: 'requested' | 'working' | 'ready' | 'error'; verdict?: Verdict; read?: string; note?: string; message?: string };
}

export interface PaperIO {
  /** The newest photo of this question taken after `since`, live. */
  watch: (qid: string, since: number, on: (a: Attempt | null) => void) => () => void;
  /** Keeps the photo on the phone first, then sends it. Resolves false when it is still waiting to go. */
  send: (q: { id: string; q: string; a: string }, file: File) => Promise<boolean>;
}

/** A photo taken this long ago is still the answer in hand, so a reload after the camera does not lose sight of it. */
const RECENT = 30 * 60_000;
const SAID: Record<Verdict, string> = { right: 'This matches the answer', partial: 'Part of it is missing', wrong: 'This does not match', unreadable: 'The writing could not be read' };

interface Props { io: PaperIO; q: { id: string; q: string; a: string }; reveal: () => void; verdict: (v: Verdict | null) => void; since?: number | undefined }

export function PaperAnswer({ io, q, reveal, verdict, since }: Props) {
  const [from] = useState(() => since ?? Date.now() - RECENT);
  const [got, setGot] = useState<Attempt | null>(null);
  const [mine, setMine] = useState<{ url: string; at: number } | null>(null);
  const [note, setNote] = useState('');
  const tell = useRef({ reveal, verdict });
  tell.current = { reveal, verdict };
  useEffect(() => io.watch(q.id, from, setGot), [io, q.id, from]);
  useEffect(() => () => { if (mine) URL.revokeObjectURL(mine.url); }, [mine]);
  // The photo just taken stands until its own record arrives.
  const a = got && (!mine || got.at >= mine.at) ? got : null;
  const has = !!(a || mine);
  const v = a?.check?.status === 'ready' ? a.check.verdict ?? null : null;
  useEffect(() => { if (has) tell.current.reveal(); }, [has]);
  useEffect(() => { tell.current.verdict(v); }, [v]);
  const pick = (list: FileList | null) => {
    const f = list?.[0];
    if (!f) return;
    setMine({ url: URL.createObjectURL(f), at: Date.now() });
    setNote('Sending the photo');
    io.send(q, f).then(
      (sent) => setNote(sent ? '' : 'The photo is saved on this phone and goes when it can. You can mark yourself meanwhile.'),
      (e: unknown) => setNote(e instanceof Error ? e.message : 'The photo could not be kept. Take it again.'),
    );
  };
  const src = mine && !a?.thumb ? mine.url : a?.thumb;
  const waiting = a && (a.check?.status === 'requested' || a.check?.status === 'working');
  return (
    <div className="cr-paper">
      {src ? (a?.viewUrl ? <a href={a.viewUrl} target="_blank" rel="noreferrer"><img src={src} alt="Your answer on paper" /></a> : <img src={src} alt="Your answer on paper" />) : null}
      <div role="status">
        {v ? <p className="cr-verdict" data-v={v}><b>{SAID[v]}</b>{a?.check?.note ? ` ${a.check.note}` : ''}</p> : null}
        {v && a?.check?.read ? <details className="cr-src"><summary>What was read from the photo</summary><p>{a.check.read}</p></details> : null}
        {waiting ? <p className="cr-hint">Your PC is checking it. You can mark yourself without waiting.</p> : null}
        {a?.check?.status === 'error' ? <p className="cr-hint">{a.check.message ?? 'It could not be checked.'} The photo is kept, so mark yourself.</p> : null}
        {note && !a ? <p className="cr-hint">{note}</p> : null}
      </div>
      <label className="cr-shoot">{has ? 'Take another photo' : 'Answer on paper'}<input type="file" accept="image/*" capture="environment" onChange={(e) => { pick(e.target.files); e.target.value = ''; }} /></label>
    </div>
  );
}
