/**
 * A file on its way to Drive through his PC, so that the app never has to open Google's window (nmy1788lljdd:
 * "Many times when I upload an attachment this appears, its a bit annoying"). Google gives a web page access for an
 * hour at a time and renews it only in a window; the PC can keep a sign-in for good.
 *
 * The file is cut into pieces in Firestore, then a small document says they are all there. The PC (PM/relaunch/drive_up.py)
 * saves the file and writes the Drive record back. The document is named after the queue item, so a try that was cut
 * short continues instead of sending a second copy. Pure logic with an injected wire, like uploadqueue.ts.
 */
import type { Uploaded } from './drive';

/** Under Firestore's 1 MB for one document. */
export const PIECE = 700_000;

export interface UploadDoc {
  state: 'sent' | 'done' | 'failed' | 'cancelled';
  name: string; type: string; size: number; parts: number; at: number;
  result?: Uploaded; error?: string;
}

export interface PcWire {
  read(id: string): Promise<UploadDoc | null>;
  putPart(name: string, data: Uint8Array, at: number): Promise<void>;
  write(id: string, d: UploadDoc | { state: 'cancelled' }): Promise<void>;
  /** Calls back on every change until the returned function is called. */
  watch(id: string, cb: (d: UploadDoc | null) => void): () => void;
}

/** The PC has not answered yet. The file is safe, and the next try finds the answer. */
export class PcWaiting extends Error {
  constructor() { super('Your PC has not answered yet. They will go by themselves when it does, or tap Finish now to send them through Google.'); this.name = 'PcWaiting'; }
}

/** The PC has the file and could not save it. */
export class PcFailed extends Error {
  constructor(why?: string) { super(why || 'Your PC could not save it. Tap Finish now to send it through Google.'); this.name = 'PcFailed'; }
}

function answer(wire: PcWire, id: string, ms: number): Promise<UploadDoc | null> {
  return new Promise((res) => {
    let stop: (() => void) | null = null;
    let over = false;
    const end = (d: UploadDoc | null) => { if (over) return; over = true; clearTimeout(timer); stop?.(); res(d); };
    const timer = setTimeout(() => end(null), ms);
    stop = wire.watch(id, (d) => { if (d && (d.state === 'done' || d.state === 'failed')) end(d); });
    if (over) stop();
  });
}

/** `again` sends a file afresh that the PC could not save; without it the reason is only shown. */
export async function viaPc(wire: PcWire, id: string, file: Blob & { name: string }, wait: number, again: boolean): Promise<Uploaded> {
  const before = await wire.read(id);
  if (before?.state === 'done' && before.result) return before.result;
  if (before?.state === 'failed' && !again) throw new PcFailed(before.error);
  if (before?.state !== 'sent') {
    const at = Date.now();
    const parts = Math.max(1, Math.ceil(file.size / PIECE));
    for (let i = 0; i < parts; i += 1) {
      await wire.putPart(`${id}-${i}`, new Uint8Array(await file.slice(i * PIECE, (i + 1) * PIECE).arrayBuffer()), at);
    }
    await wire.write(id, { state: 'sent', name: file.name || 'attachment', type: file.type || 'application/octet-stream', size: file.size, parts, at });
  }
  const d = await answer(wire, id, wait);
  if (!d) throw new PcWaiting();
  if (d.state === 'done' && d.result) return d.result;
  throw new PcFailed(d.error);
}

/** Before the app sends a file itself: the record if the PC has it after all, else tell the PC to leave it. */
export async function takeBack(wire: PcWire, id: string): Promise<Uploaded | null> {
  const d = await wire.read(id);
  if (d?.state === 'done' && d.result) return d.result;
  if (d) await wire.write(id, { state: 'cancelled' });
  return null;
}
