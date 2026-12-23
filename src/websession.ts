/**
 * The app's half of the Web tab: a browser runs on his PC (PM/relaunch/browser.py) and this shows and drives it.
 *
 * Three documents under users/{uid}/browser, each overwritten in place. `client` is written here, `pc` and `frame` there.
 * Everything but the numbering is encrypted with a key made for this one session and held in memory only, so what he types
 * and what the pages show cannot be read from Firestore, or from the offline copy on the phone. Nothing here is stored.
 */
export interface WebTabInfo { id: number; title: string; url: string }
export interface WebField {
  kind: 'text' | 'select'; label: string; y: number; h: number;
  secret?: boolean; multiline?: boolean; filled?: boolean; mode?: 'text' | 'email' | 'numeric' | 'url';
  index?: number; options?: string[];
}
export interface WebMeta {
  tabs: WebTabInfo[]; tab?: number | null; w?: number; h?: number; starting?: boolean; notice?: string;
  field?: WebField; ask?: { id: string; kind: 'input' | 'allow'; text: string };
  dialog?: { type: string; text: string };
}
export type WebEvent =
  | { t: 'open'; url: string } | { t: 'back' | 'forward' | 'reload' | 'new' | 'blur' }
  | { t: 'tap'; x: number; y: number } | { t: 'scroll'; x: number; y: number; dx?: number; dy: number }
  | { t: 'type'; text: string; replace?: boolean; enter?: boolean } | { t: 'key'; k: string }
  | { t: 'select'; i: number } | { t: 'tab' | 'close'; id: number }
  | { t: 'dialog'; ok: boolean; text?: string } | { t: 'answer'; id: string; ok: boolean };

export type Phase = 'connecting' | 'live' | 'silent' | 'elsewhere' | 'failed';
export interface WebState { phase: Phase; meta: WebMeta | null; frame: string | null; busy: boolean }

export interface PcDoc { sid: string; pub: string; ack: number; n: number; d: Uint8Array }
export interface FrameDoc { sid: string; n: number; d: Uint8Array }
export interface ClientDoc {
  sid: string; pub: string; opened: number; w: number; h: number; beat: number;
  q: { n: number; d: Uint8Array }[]; closed?: boolean;
}
export interface Wire {
  put(d: ClientDoc): Promise<void>;
  watchPc(on: (d: PcDoc | null) => void): () => void;
  watchFrame(on: (d: FrameDoc | null) => void): () => void;
}

const INFO = 'nexo-browser-v1';
export const BEAT_MS = 30_000;
export const SILENT_MS = 15_000;
type Bytes = Uint8Array<ArrayBuffer>;
const utf8 = (s: string) => new TextEncoder().encode(s) as Bytes;
const toB64 = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b)));
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)) as Bytes;

export const makeKeys = () => crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']) as Promise<CryptoKeyPair>;
export const publicHalf = async (k: CryptoKeyPair) => toB64(await crypto.subtle.exportKey('raw', k.publicKey));

export async function sessionKey(mine: CryptoKeyPair, peer: string, sid: string): Promise<CryptoKey> {
  const pub = await crypto.subtle.importKey('raw', fromB64(peer), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: pub }, mine.privateKey, 256);
  const base = await crypto.subtle.importKey('raw', shared, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: utf8(sid), info: utf8(INFO) }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function seal(key: CryptoKey, sid: string, kind: string, n: number, raw: Uint8Array): Promise<Uint8Array> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: utf8(`${sid}|${kind}|${n}`) }, key, raw as Bytes));
  const out = new Uint8Array(12 + body.length);
  out.set(iv);
  out.set(body, 12);
  return out;
}

export async function unseal(key: CryptoKey, sid: string, kind: string, n: number, blob: Uint8Array): Promise<Bytes> {
  const b = blob as Bytes;
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12), additionalData: utf8(`${sid}|${kind}|${n}`) }, key, b.slice(12)));
}

export class WebSession {
  private sid = '';
  private keys: CryptoKeyPair | null = null;
  private pub = '';
  private key: CryptoKey | null = null;
  private peer = '';
  private n = 0;
  private q: { n: number; d: Uint8Array }[] = [];
  private opened = 0;
  private seenPc = 0;
  private seenFrame = 0;
  private heldFrame: FrameDoc | null = null;
  private stops: (() => void)[] = [];
  private timers: ReturnType<typeof setInterval>[] = [];
  private silent: ReturnType<typeof setTimeout> | undefined;
  private writing = false;
  private dirty = false;
  private over = false;
  private chain: Promise<void> = Promise.resolve();
  state: WebState = { phase: 'connecting', meta: null, frame: null, busy: false };

  constructor(private wire: Wire, private size: { w: number; h: number }, private on: (s: WebState) => void) {}

  async start(): Promise<void> {
    try {
      this.keys = await makeKeys();
      this.pub = await publicHalf(this.keys);
    } catch { this.set({ phase: 'failed' }); return; }
    if (this.over) return;
    this.opened = Date.now();
    this.sid = `${this.opened.toString(36)}-${toB64(crypto.getRandomValues(new Uint8Array(9)).buffer).replace(/[+/=]/g, '')}`;
    this.stops = [
      this.wire.watchPc((d) => this.inOrder(() => this.onPc(d))),
      this.wire.watchFrame((d) => this.inOrder(() => this.onFrame(d))),
    ];
    this.write();
    this.timers = [setInterval(() => this.write(), BEAT_MS)];
    this.silent = setTimeout(() => { if (this.state.phase === 'connecting') this.set({ phase: 'silent' }); }, SILENT_MS);
  }

  /** Runs each document through in the order it arrived, since decrypting is not instant. */
  private inOrder(f: () => Promise<void>): void {
    this.chain = this.chain.then(() => (this.over ? undefined : f())).catch(() => {});
  }

  private set(s: Partial<WebState>): void {
    if (this.over) return;
    this.state = { ...this.state, ...s, busy: this.q.length > 0 };
    this.on(this.state);
  }

  private async onPc(d: PcDoc | null): Promise<void> {
    const live = this.state.phase === 'live';
    if (!d) { if (live) { this.halt(); this.set({ phase: 'connecting' }); this.onLost?.(); } return; }
    if (d.sid !== this.sid) { if (live) { this.halt(); this.set({ phase: 'elsewhere' }); } return; }
    if (d.pub !== this.peer) {
      this.key = await sessionKey(this.keys as CryptoKeyPair, d.pub, this.sid);
      // A new key means the service restarted, so whatever was still waiting was sealed for the old one.
      if (this.peer) this.q = [];
      this.peer = d.pub;
      this.seenPc = 0;
      this.seenFrame = 0;
    }
    if (d.n <= this.seenPc) return;
    const meta = JSON.parse(new TextDecoder().decode(await unseal(this.key as CryptoKey, this.sid, 'pc', d.n, d.d))) as WebMeta;
    this.seenPc = d.n;
    const had = this.q.length;
    this.q = this.q.filter((i) => i.n > d.ack);
    this.set({ phase: 'live', meta });
    if (had > 0 && this.q.length === 0) this.write();   // so nothing he typed stays in the document, sealed or not
    const f = this.heldFrame;
    if (f) { this.heldFrame = null; await this.onFrame(f); }
  }

  /** Called when the PC ended the session, for example after the phone was away; the tab opens a new one. */
  onLost: (() => void) | undefined;

  private async onFrame(d: FrameDoc | null): Promise<void> {
    if (!d || d.sid !== this.sid || d.n <= this.seenFrame) return;
    if (!this.key) { this.heldFrame = d; return; }
    const jpg = await unseal(this.key, this.sid, 'frame', d.n, d.d);
    if (this.over) return;
    this.seenFrame = d.n;
    const old = this.state.frame;
    this.set({ frame: URL.createObjectURL(new Blob([jpg], { type: 'image/jpeg' })) });
    if (old) setTimeout(() => URL.revokeObjectURL(old), 1000);
  }

  send(ev: WebEvent): void {
    this.inOrder(async () => {
      if (!this.key) return;
      this.n += 1;
      const n = this.n;
      this.q = [...this.q, { n, d: await seal(this.key, this.sid, 'in', n, utf8(JSON.stringify(ev))) }];
      this.set({});
      this.write();
    });
  }

  resize(w: number, h: number): void {
    if (w === this.size.w && h === this.size.h) return;
    this.size = { w, h };
    if (this.sid) this.write();
  }

  /** One write at a time; whatever changes meanwhile goes in the next, so a burst of taps is not a burst of writes. */
  private write(closed = false): void {
    if (!this.sid || (this.over && !closed)) return;
    if (this.writing && !closed) { this.dirty = true; return; }
    this.writing = true;
    const doc: ClientDoc = { sid: this.sid, pub: this.pub, opened: this.opened, ...this.size, beat: Date.now(), q: this.q, ...(closed ? { closed, q: [] } : {}) };
    void this.wire.put(doc).catch(() => {}).then(() => {
      this.writing = false;
      if (this.dirty) { this.dirty = false; this.write(); }
    });
  }

  private halt(): void {
    this.stops.forEach((s) => s());
    this.timers.forEach(clearInterval);
    clearTimeout(this.silent);
    this.stops = [];
    this.timers = [];
  }

  stop(): void {
    const say = this.state.phase !== 'elsewhere' && this.sid !== '';
    this.halt();
    this.over = true;
    this.q = [];
    if (say) this.write(true);
    if (this.state.frame) URL.revokeObjectURL(this.state.frame);
    this.key = null;
    this.keys = null;
  }
}

// ---- the picture and the finger ----------------------------------------------------------------------

/** How the picture sits in its window: zoom, and how far it is moved, in window pixels. */
export interface View { z: number; x: number; y: number }
export const FULL: View = { z: 1, x: 0, y: 0 };
export interface Box { stageW: number; stageH: number; pageW: number; pageH: number }

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));
const scale = (b: Box) => b.stageW / b.pageW;

export function fit(v: View, b: Box): View {
  const z = clamp(v.z, 1, 4);
  return { z, x: clamp(v.x, 0, b.stageW * z - b.stageW), y: clamp(v.y, 0, b.pageH * scale(b) * z - b.stageH) };
}

/** Move the picture by a drag. What it cannot move by itself is `rest`, in page pixels, for the page to scroll. */
export function pan(v: View, dx: number, dy: number, b: Box): { view: View; rest: number } {
  const view = fit({ z: v.z, x: v.x + dx, y: v.y + dy }, b);
  return { view, rest: (v.y + dy - view.y) / (scale(b) * v.z) };
}

/** Zoom to `z` keeping the point under the fingers where it is. */
export function zoomAt(v: View, z: number, px: number, py: number, b: Box): View {
  const to = clamp(z, 1, 4);
  const k = to / v.z;
  return fit({ z: to, x: (v.x + px) * k - px, y: (v.y + py) * k - py }, b);
}

/** The place on the page under a point of the window, or null when it is outside the picture. */
export function toPage(v: View, px: number, py: number, b: Box): { x: number; y: number } | null {
  const s = scale(b) * v.z;
  const x = (px + v.x) / s;
  const y = (py + v.y) / s;
  return x < 0 || y < 0 || x > b.pageW || y > b.pageH ? null : { x: Math.round(x), y: Math.round(y) };
}

/** Keep the field he is typing into in sight when the keyboard or the chat takes part of the window. */
export function showField(v: View, f: { y: number; h: number }, b: Box): View {
  const s = scale(b) * v.z;
  const top = f.y * s;
  const bottom = (f.y + f.h) * s;
  if (top >= v.y + 8 && bottom <= v.y + b.stageH - 8) return fit(v, b);
  return fit({ ...v, y: top - Math.max(8, (b.stageH - (bottom - top)) / 2) }, b);
}

export function hostOf(url: string): string {
  try { return new URL(url).host.replace(/^www\./, ''); } catch { return ''; }
}
