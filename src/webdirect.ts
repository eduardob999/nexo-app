/**
 * The app's half of the direct line to the PC (PM/relaunch/browser_direct.py): the same sealed documents as in Firestore, over
 * two data channels, `c` for words and `p` for pictures. Firestore introduces the two sides and takes over whenever this breaks.
 */
import type { ClientDoc, FrameDoc, PcDoc } from './websession';

const STUN = 'stun:stun.l.google.com:19302';
const GATHER_MS = 1500;

const toB64 = (b: Uint8Array) => { let s = ''; for (const c of b) s += String.fromCharCode(c); return btoa(s); };
export const clientText = (d: ClientDoc) => JSON.stringify({ ...d, q: d.q.map((i) => ({ n: i.n, d: toB64(i.d) })) });

export type LineDoc = (PcDoc | FrameDoc) & { k: 'pc' | 'frame' | 'more' | 'video' };
/** Puts the pieces of a document together: 1 marks the last one. */
export class Joiner {
  private parts: Uint8Array[] = [];
  add(piece: ArrayBuffer): LineDoc | null {
    const b = new Uint8Array(piece);
    this.parts.push(b.subarray(1));
    if (b[0] !== 1) return null;
    const raw = new Uint8Array(this.parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of this.parts) { raw.set(p, at); at += p.length; }
    this.parts = [];
    const n = (raw[0] ?? 0) * 256 + (raw[1] ?? 0);
    return { ...JSON.parse(new TextDecoder().decode(raw.subarray(2, 2 + n))), d: raw.slice(2 + n) } as LineDoc;
  }
}

export class Line {
  private pc: RTCPeerConnection;
  private c: RTCDataChannel;
  private p: RTCDataChannel;
  private over = false;

  constructor(on: (d: LineDoc) => void, private onChange: (open: boolean) => void) {
    this.pc = new RTCPeerConnection({ iceServers: [{ urls: STUN }] });
    [this.c, this.p] = (['c', 'p'] as const).map((name) => {
      const ch = this.pc.createDataChannel(name);
      ch.binaryType = 'arraybuffer';
      const join = new Joiner();
      ch.onmessage = (e) => { const d = join.add(e.data as ArrayBuffer); if (d) on(d); };
      ch.onopen = () => { if (this.open) this.onChange(true); };
      ch.onclose = () => this.end();
      return ch;
    }) as [RTCDataChannel, RTCDataChannel];
    this.pc.onconnectionstatechange = () => { if (['failed', 'disconnected', 'closed'].includes(this.pc.connectionState)) this.end(); };
  }

  get open(): boolean { return !this.over && this.c.readyState === 'open' && this.p.readyState === 'open'; }

  /** This side's half, with every address it found. */
  async offer(): Promise<string> {
    await this.pc.setLocalDescription(await this.pc.createOffer());
    await new Promise<void>((done) => {
      if (this.pc.iceGatheringState === 'complete') { done(); return; }
      this.pc.onicegatheringstatechange = () => { if (this.pc.iceGatheringState === 'complete') done(); };
      setTimeout(done, GATHER_MS);
    });
    return this.pc.localDescription?.sdp ?? '';
  }

  async accept(sdp: string): Promise<void> { if (!this.over) await this.pc.setRemoteDescription({ type: 'answer', sdp }); }

  put(d: ClientDoc): boolean {
    if (!this.open) return false;
    try { this.c.send(clientText(d)); return true; } catch { return false; }
  }

  end(): void {
    if (this.over) return;
    this.over = true;
    this.pc.close();
    this.onChange(false);
  }
}
