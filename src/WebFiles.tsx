import { useRef, useState } from 'react';
import type { WebFile, WebWants } from './websession';

export const MAX_FILE = 20_000_000;
export const sizeWords = (n: number): string => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1000))} KB`);

/** The page asks for a file: he chooses it on the device he is holding. */
export function SendFile({ wants, onSend, onCancel }: { wants: WebWants; onSend: (files: File[]) => Promise<void>; onCancel: () => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const take = (list: FileList | null) => {
    const files = [...(list ?? [])];
    if (files.length === 0) return;
    if (files.reduce((s, f) => s + f.size, 0) > MAX_FILE) { setNote('That is over 20 MB, the most that can be sent from here.'); return; }
    setBusy(true);
    setNote(`Sending ${files.length === 1 ? files[0]!.name : `${files.length} files`}`);
    onSend(files).catch(() => { setBusy(false); setNote('It was not sent. Try again.'); });
  };
  return (
    <section className="web-panel" role="alertdialog" aria-label="The page asks for a file">
      <p role="status">{note || `The page asks for ${wants.many ? 'files' : 'a file'}.`}</p>
      <input ref={ref} type="file" hidden multiple={wants.many} accept={wants.accept || undefined} onChange={(e) => { take(e.target.files); e.target.value = ''; }} />
      <div className="web-row">
        <button type="button" className="chip-btn" disabled={busy} onClick={onCancel}>Cancel</button>
        <button type="button" className="chip-btn primary" disabled={busy} onClick={() => ref.current?.click()}>{wants.many ? 'Choose files' : 'Choose a file'}</button>
      </div>
    </section>
  );
}

/** The page gave a file: it waits on the PC until he takes it. */
export function TakeFile({ file, onTake, onDrop }: { file: WebFile; onTake: () => Promise<Blob>; onDrop: () => void }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const take = async () => {
    setBusy(true);
    setNote('Bringing it here');
    try {
      const url = URL.createObjectURL(await onTake());
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      onDrop();
    } catch { setBusy(false); setNote('It did not arrive. Try again.'); }
  };
  return (
    <section className="web-panel" role="alertdialog" aria-label="A file from the page">
      <p role="status"><strong>{file.name}</strong> <span className="mut">{note || sizeWords(file.size)}</span></p>
      <div className="web-row">
        <button type="button" className="chip-btn" disabled={busy} onClick={onDrop}>No</button>
        <button type="button" className="chip-btn primary" disabled={busy} onClick={() => { void take(); }}>Save here</button>
      </div>
    </section>
  );
}
