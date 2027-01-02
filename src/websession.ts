/**
 * The app's half of the Web tab: a browser runs on his PC (PM/relaunch/browser.py) and this shows and drives it.
 *
 * Four documents under users/{uid}/browser, each overwritten in place. `client` is written here; `pc`, `frame` (the window)
 * and `more` (the two screens under it, so a swipe has something to show at once) there.
 * Everything but the numbering is encrypted with a key made for this one session and held in memory only, so what he types
 * and what the pages show cannot be read from Firestore, or from the offline copy on the phone. Nothing here is stored.
 */
import type { LineDoc } from './webdirect';
import { canVideo, onQuality, quality, VideoFeed, type VideoAsk, type VideoHead } from './webvideo';

export interface WebTabInfo { id: number; title: string; url: string }
export interface WebField {
  kind: 'text' | 'select'; label: string; y: number; h: number;
  secret?: boolean; multiline?: boolean; filled?: boolean; mode?: 'text' | 'email' | 'numeric' | 'url';
  index?: number; options?: string[];
  /** Which field of the page it is, and its place in picture pixels: `y` from the top of the window, `top` of the page. */
  id?: string; x?: number; w?: number; top?: number;
  /** Another empty field follows in the same form. */
  next?: boolean;
  /** It belongs to a sign-in of this site, with this name filled in so far. */
  login?: { site: string; user: string };
  /** What the phone's own keyboard may offer to fill. */
  auto?: string;
}
export interface WebPlace { name: string; url: string }
export interface WebUnder { id: string; link: string; image: string; label: string; text: string }
/** A button on the start page. `icon` is a data address or empty. */
export interface StartSite { name: string; url: string; icon: string; in: boolean }
/** A page asks for a file. */
export interface WebWants { id: string; many: boolean; accept: string }
/** A file a page gave. `parts` once its pieces can be fetched. */
export interface WebFile { id: string; name: string; size: number; parts?: number[] | null }
/** A site he signed in to. `until`: a day, or 'restart' when the site gives none. */
export interface SignedSite { site: string; since: string; until: string }
export interface WebMeta {
  back?: 1; forward?: 1; loading?: 1; under?: WebUnder; places?: WebPlace[]; entered?: { id: string; site: string };
  /** Parts in sight that move by themselves: left, top, width, height in picture pixels, and 1 sideways + 2 up and down. */
  own?: [number, number, number, number, number][];
  tabs: WebTabInfo[]; tab?: number | null; w?: number; h?: number; starting?: boolean; notice?: string; line?: 1; rtc?: { id: string; sdp: string };
  field?: WebField; ask?: { id: string; kind: 'input' | 'allow'; text: string; tab?: number; going?: boolean;
    /** Nexo waits for him before a step that runs out, so his press says he is there. */
    ready?: boolean;
    /** One thing at a time: which of how many, and where its control is, in picture pixels from the top of the page. */
    step?: number; steps?: number; spot?: [number, number, number, number] };
  sites?: SignedSite[]; start?: { pins: StartSite[]; recent: StartSite[] }; pinned?: boolean; desktop?: boolean; wants?: WebWants; file?: WebFile; copied?: { id: string; text: string };
  dialog?: { type: string; text: string };
}
export type WebEvent =
  | { t: 'open'; url: string } | { t: 'back' | 'forward' | 'reload' | 'new' | 'blur' }
  | { t: 'tap'; x: number; y: number } | { t: 'scroll'; x: number; y: number; dx?: number; dy: number; k?: number } | { t: 'to'; y: number; k: number }
  | { t: 'type'; text: string; replace?: boolean; enter?: boolean; next?: boolean } | { t: 'key'; k: string; n?: number }
  | { t: 'click'; x: number; y: number; n?: number; right?: boolean } | { t: 'hover'; x: number; y: number } | { t: 'drag'; x: number; y: number; x2: number; y2: number }
  | { t: 'copy' | 'copied' | 'nofile' } | { t: 'pin' } | { t: 'unpin'; url?: string } | { t: 'desktop'; on: boolean } | { t: 'getfile' | 'gotfile'; id: string }
  | { t: 'files'; id: string; files: { name: string; type: string; parts: number[] }[] }
  | { t: 'select'; i: number } | { t: 'tab' | 'close'; id: number }
  | { t: 'touch'; p: 'start' | 'move' | 'end' | 'cancel'; x: number; y: number } | { t: 'path'; pts: [number, number, number][] } | { t: 'hold'; x: number; y: number } | { t: 'unhold' | 'keptlogin' }
  | { t: 'places'; on: boolean } | { t: 'login'; site: string; user: string; password: string } | { t: 'step'; id: string; to: number } | { t: 'rtc'; id: string; sdp: string } | { t: 'next' } | { t: 'notyet'; id: string } | { t: 'sites'; on: boolean } | { t: 'signout'; site: string }
  | { t: 'dialog'; ok: boolean; text?: string } | { t: 'answer'; id: string; ok: boolean };

export type Phase = 'connecting' | 'live' | 'silent' | 'elsewhere' | 'failed';
/** Where the PC's window is on the page, in picture pixels, and the last swipe (`k`) it had carried out by then. */
export interface Place { page: string; y: number; h: number; full: number; k?: number }
/** A piece of the page the phone holds, and where on the page it goes. */
export interface Pic { url: string; page: string; y: number; h: number; /** Older than the video that shows. */ under?: true }
type Piece = Pick<Pic, 'page' | 'y' | 'h'>;
export interface WebState { /** Straight to the PC, not through Firestore. */ direct?: boolean; phase: Phase; meta: WebMeta | null; at: Place | null; pics: Pic[]; busy: boolean;
  /** Live video, from its first frame until it ends. The frames are taken from here, not through the state: they are too many. */
  video?: VideoFeed | null }

export interface PcDoc { sid: string; pub: string; ack: number; n: number; d: Uint8Array }
export type PicKind = 'frame' | 'more';
export interface FrameDoc { sid: string; n: number; d: Uint8Array }
export interface ClientDoc {
  sid: string; pub: string; opened: number; w: number; h: number; beat: number; tall: 1; mouse?: 1; video?: VideoAsk;
  q: { n: number; d: Uint8Array }[]; closed?: boolean;
}
export interface DirectLine { open: boolean; offer(): Promise<string>; accept(sdp: string): Promise<void>; put(d: ClientDoc): boolean; end(): void }
export interface Wire {
  /** A direct line to the PC, where the device can make one. */
  line?(on: (d: LineDoc) => void, onChange: (open: boolean) => void): DirectLine;
  putPart?(name: string, d: FrameDoc): Promise<void>;
  getPart?(name: string): Promise<FrameDoc | null>;
  put(d: ClientDoc): Promise<void>;
  watchPc(on: (d: PcDoc | null) => void): () => void;
  watchFrame(kind: PicKind, on: (d: FrameDoc | null) => void): () => void;
}

const INFO = 'nexo-browser-v1';
const LINE_WAIT = 12_000;   // ms for a direct line to open
const LINE_TRIES = 4;
const PART = 700_000;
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

/** The place and the JPEG in a picture document. A picture alone, from a PC that has not been updated, has no place. */
export function openPicture(raw: Bytes): { at: Place | null; jpg: Bytes } {
  if (raw[0] === 0xff && raw[1] === 0xd8) return { at: null, jpg: raw };
  const n = (raw[0] ?? 0) * 256 + (raw[1] ?? 0);
  return { at: JSON.parse(new TextDecoder().decode(raw.slice(2, 2 + n))) as Place, jpg: raw.slice(2 + n) };
}

const HELD = 8;
/** The pieces to keep once `pic` arrives, newest last: same page only, and nothing it covers whole. */
export function hold(pics: Pic[], pic: Pic): Pic[] {
  return [...pics.filter((p) => p.page === pic.page && (p.y < pic.y - 1 || p.y + p.h > pic.y + pic.h + 1)), pic].slice(-HELD);
}

/** Wait until a picture can be drawn, so the one under it is not replaced by a blank for a moment. */
async function drawable(url: string): Promise<void> {
  if (typeof Image === 'undefined') return;
  const im = new Image();
  im.src = url;
  await im.decode().catch(() => {});
}

export class WebSession {
  private sid = '';
  private keys: CryptoKeyPair | null = null;
  private pub = '';
  private key: CryptoKey | null = null;
  private peer = '';
  private n = 0;
  private q: { n: number; d: Uint8Array; to?: true }[] = [];
  private opened = 0;
  private seenPc = 0;
  private seenFrame = { frame: 0, more: 0 };
  private heldFrame = new Map<PicKind, FrameDoc>();
  private stops: (() => void)[] = [];
  private timers: ReturnType<typeof setInterval>[] = [];
  private silent: ReturnType<typeof setTimeout> | undefined;
  private writing = false;
  private dirty = false;
  private over = false;
  private chain: Promise<void> = Promise.resolve();
  private line: DirectLine | null = null;
  private lineId = '';
  private tries = 0;
  private lineTimer: ReturnType<typeof setTimeout> | undefined;
  private asks: VideoAsk | undefined;     // the video asked for; not while this browser cannot show it, nor after it failed here
  private feed: VideoFeed | null = null;
  private seenVideo = 0;
  private shownVideo = 0;                 // the number of the newest frame that was decoded
  private last: Place | null = null;      // the newest place of the window, by video or picture
  private stored = { at: 0, q: 0 };       // the last write to Firestore: when, and how much was waiting in it
  state: WebState = { phase: 'connecting', meta: null, at: null, pics: [], busy: false };

  constructor(private wire: Wire, private size: { w: number; h: number }, private on: (s: WebState) => void, private mouse = false) {}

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
      ...(['frame', 'more'] as const).map((kind) => this.wire.watchFrame(kind, (d) => this.inOrder(() => this.onFrame(kind, d)))),
    ];
    this.write();
    this.timers = [setInterval(() => this.write(), BEAT_MS)];
    if (this.wire.line) void canVideo().then((can) => {
      if (!can || this.over) return;
      this.asks = quality();
      this.stops.push(onQuality((q) => { if (this.asks && this.asks !== q) { this.asks = q; this.write(); } }));
      this.write();
    });
    this.silent = setTimeout(() => { if (this.state.phase === 'connecting') this.set({ phase: 'silent' }); }, SILENT_MS);
  }

  /** Runs each document through in the order it arrived, since decrypting is not instant. */
  private inOrder(f: () => Promise<void>): void {
    this.chain = this.chain.then(() => (this.over ? undefined : f())).catch(() => {});
  }

  private set(s: Partial<WebState>): void {
    if (this.over) return;
    this.state = { ...this.state, ...s, busy: this.waits };
    this.on(this.state);
  }

  /** Something he did is on its way. The places of a scroll do not count: they come many a second, and each would draw the tab again. */
  private get waits(): boolean { return this.q.some((i) => !i.to); }

  /** The PC has everything he did up to here. */
  private acked(ack: number): void {
    const had = this.q.length;
    this.q = this.q.filter((i) => i.n > ack);
    if (had > 0 && this.q.length === 0) this.write();   // so nothing he typed stays in the document, sealed or not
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
      this.seenFrame = { frame: 0, more: 0 };
      this.seenVideo = 0;
      this.endVideo();
    }
    if (d.n <= this.seenPc) return;
    const meta = JSON.parse(new TextDecoder().decode(await unseal(this.key as CryptoKey, this.sid, 'pc', d.n, d.d))) as WebMeta;
    this.seenPc = d.n;
    this.acked(d.ack);
    this.set({ phase: 'live', meta });
    if (meta.line) this.reach();
    if (meta.rtc && meta.rtc.id === this.lineId) { this.lineId = ''; void this.line?.accept(meta.rtc.sdp).catch(() => this.line?.end()); }
    const held = [...this.heldFrame];
    this.heldFrame.clear();
    for (const [kind, f] of held) await this.onFrame(kind, f);
  }

  /** Called when the PC ended the session, for example after the phone was away; the tab opens a new one. */
  onLost: (() => void) | undefined;

  private async onFrame(kind: PicKind, d: FrameDoc | null): Promise<void> {
    if (!d || d.sid !== this.sid || d.n <= this.seenFrame[kind]) return;
    if (!this.key) { this.heldFrame.set(kind, d); return; }
    const { at, jpg } = openPicture(await unseal(this.key, this.sid, kind, d.n, d.d));
    if (this.over) return;
    const h = this.state.meta?.h ?? this.size.h;
    const place = at ?? { page: '', y: 0, h, full: h };
    const was = this.last;
    // The screens under a page he has already left, or under one whose own picture has not come yet: kept until the next one.
    if (kind === 'more' && place.page !== was?.page) { this.heldFrame.set(kind, d); return; }
    this.seenFrame[kind] = d.n;
    const url = URL.createObjectURL(new Blob([jpg], { type: 'image/jpeg' }));
    await drawable(url);
    const under = d.n < this.shownVideo;
    // The video has passed a window that is older than it, as the stored copy always is.
    if (this.over || (under && kind === 'frame') || (kind === 'more' && place.page !== this.last?.page)) { URL.revokeObjectURL(url); return; }
    // The page changed its length without being scrolled, so what is held from under the window is no longer true.
    const shifted = kind === 'frame' && was?.page === place.page && was.k === place.k && Math.abs(was.full - place.full) > 2;
    const pics = hold(shifted ? this.state.pics.filter((p) => p.y < place.y) : this.state.pics, { url, page: place.page, y: place.y, h: place.h, ...(under ? { under } : {}) });
    if (kind === 'frame') { this.last = place; this.feed?.drop(); }
    this.show(pics, kind === 'frame' ? { at: place } : {});
    if (kind === 'frame') await this.onHeldMore();
  }

  private show(pics: Pic[], s: Partial<WebState>): void {
    const gone = this.state.pics.filter((p) => !pics.includes(p));
    this.set({ ...s, pics });
    if (gone.length > 0) setTimeout(() => gone.forEach((p) => URL.revokeObjectURL(p.url)), 1000);
  }

  private async onHeldMore(): Promise<void> {
    const more = this.heldFrame.get('more');
    if (more) { this.heldFrame.delete('more'); await this.onFrame('more', more); }
  }

  private async onVideo(d: FrameDoc): Promise<void> {
    if (d.sid !== this.sid || !this.key || d.n <= this.seenVideo) return;
    this.seenVideo = d.n;
    let got: ReturnType<typeof openPicture>;
    try { got = openPicture(await unseal(this.key, this.sid, 'video', d.n, d.d)); } catch { this.noVideo(); return; }   // the next ones stand on this one
    const head = got.at as VideoHead | null;
    if (this.over || !head) return;
    // The picture itself says what the PC has done, which is sooner than the details do.
    const busy = this.waits;
    this.acked(head.a);
    if (busy !== this.waits) this.set({});
    if (!this.asks) return;
    try { this.feed ??= new VideoFeed((h, n) => this.onShown(h, n), () => this.noVideo()); } catch { this.noVideo(); return; }
    this.feed.feed(head, d.n, got.jpg);
  }

  /** A frame is ready to be drawn. Only what changes on the page itself goes through the state. */
  private onShown(at: VideoHead, n: number): boolean {
    if (this.over || n < this.seenFrame.frame) return false;
    const was = this.last;
    this.shownVideo = n;
    this.last = at;
    const { pics } = this.state;
    const same = was?.page === at.page;
    const shifted = same && was.k === at.k && Math.abs(was.full - at.full) > 2;
    if (!this.state.video || !same || was.full !== at.full || was.h !== at.h) {
      this.show(!same ? pics.filter((p) => p.page === at.page) : shifted ? pics.filter((p) => p.y < at.y) : pics, { video: this.feed, at });
    }
    if (!same) this.inOrder(() => this.onHeldMore());
    return true;
  }

  /** Back to still pictures. The last frame stays on the screen until one of them has taken its place. */
  private endVideo(): void {
    this.feed?.end();
    this.feed = null;
    this.shownVideo = 0;
    if (this.state.video) this.set({ video: null });
  }

  /** It cannot be shown here after all, so the PC is not asked for it again. */
  private noVideo(): void {
    this.asks = undefined;
    this.endVideo();
    this.write();
  }

  /** Ask the PC for a direct line. Everything works without it, only slower, so nothing waits for this. */
  private reach(): void {
    if (this.line || this.over || !this.wire.line || this.tries >= LINE_TRIES || this.lineTimer) return;
    this.tries += 1;
    const line: DirectLine = this.wire.line(
      (d) => this.inOrder(() => (d.k === 'pc' ? this.onPc(d as PcDoc) : d.k !== 'video' ? this.onFrame(d.k, d) : this.line === line ? this.onVideo(d) : Promise.resolve())),
      (open) => {
        if (this.line !== line) return;
        clearTimeout(this.lineTimer);
        this.lineTimer = undefined;
        if (open) this.tries = 0;
        else {                                                    // a lost line, as when the phone changes network, is made again
          this.line = null;
          if (this.over) return;
          this.endVideo();
          this.lineTimer = setTimeout(() => { this.lineTimer = undefined; this.reach(); }, 1500 * this.tries + 500);
        }
        this.set({ direct: open });
        this.write();
      });
    this.line = line;
    this.lineTimer = setTimeout(() => line.end(), LINE_WAIT);
    line.offer().then((sdp) => {
      if (this.over || this.line !== line) return;
      this.lineId = `${this.sid}${this.tries}`;
      this.send({ t: 'rtc', id: this.lineId, sdp });
    }).catch(() => line.end());
  }

  send(ev: WebEvent): void {
    this.inOrder(async () => {
      if (!this.key) return;
      this.n += 1;
      const n = this.n;
      const busy = this.waits;
      this.q = [...this.q, { n, d: await seal(this.key, this.sid, 'in', n, utf8(JSON.stringify(ev))), ...(ev.t === 'to' ? { to: true as const } : {}) }];
      if (busy !== this.waits) this.set({});
      this.write();
    });
  }

  /** Files for the page: sealed pieces first, then the word that they are there. */
  async sendFiles(id: string, files: File[]): Promise<void> {
    const key = this.key;
    if (!key || !this.wire.putPart) throw new Error('no session');
    const out: { name: string; type: string; parts: number[] }[] = [];
    for (const f of files) {
      const raw = new Uint8Array(await f.arrayBuffer());
      const parts: number[] = [];
      for (let i = 0; i === 0 || i < raw.length; i += PART) {
        this.n += 1;
        const n = this.n;
        await this.wire.putPart(`up-${n}`, { sid: this.sid, n, d: await seal(key, this.sid, 'up', n, raw.slice(i, i + PART)) });
        parts.push(n);
      }
      out.push({ name: f.name, type: f.type, parts });
    }
    if (this.over) throw new Error('over');
    this.send({ t: 'files', id, files: out });
  }

  /** The file the page gave, whole. */
  async takeFile(id: string): Promise<Blob> {
    this.send({ t: 'getfile', id });
    for (let i = 0; i < 300 && !this.over; i += 1) {
      const f = this.state.meta?.file;
      if (f?.id === id && f.parts && this.key && this.wire.getPart) {
        const out: Bytes[] = [];
        for (const n of f.parts) {
          const d = await this.wire.getPart(`down-${n}`);
          if (!d) throw new Error('a piece is missing');
          out.push(await unseal(this.key, this.sid, 'down', n, d.d));
        }
        return new Blob(out, { type: 'application/octet-stream' });
      }
      await new Promise((r) => setTimeout(r, 200));
    }
    throw new Error('no answer');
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
    const doc: ClientDoc = { sid: this.sid, pub: this.pub, opened: this.opened, ...this.size, beat: Date.now(), tall: 1, ...(this.mouse ? { mouse: 1 as const } : {}), ...(this.asks ? { video: this.asks } : {}), q: this.q, ...(closed ? { closed, q: [] } : {}) };
    const direct = this.line?.put(doc) ?? false;
    // The stored copy still says he is here, and is emptied of what the PC already has.
    if (direct && !closed && !(this.stored.q > 0 && doc.q.length === 0) && doc.beat - this.stored.at < BEAT_MS - 1000) {
      this.writing = false;
      return;
    }
    this.stored = { at: doc.beat, q: doc.q.length };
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
    this.state.pics.forEach((p) => URL.revokeObjectURL(p.url));
    this.key = null;
    this.keys = null;
    clearTimeout(this.lineTimer);
    this.feed?.end();
    this.line?.end();
    this.line = null;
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

/** Which way the part of the page under a point moves by itself (1 sideways, 2 up and down, 3 both, 0 not). The innermost one counts. */
export function ownAt(own: WebMeta['own'], x: number, y: number): number {
  let how = 0;
  let size = Infinity;
  for (const [l, t, w, h, k] of own ?? []) if (x >= l && x <= l + w && y >= t && y <= t + h && w * h <= size) { how = k; size = w * h; }
  return how;
}

/** A drag of any length in at most `most` points, the first and the last among them. */
export function thin<T>(pts: T[], most = 180): T[] {
  const step = (pts.length - 1) / (most - 1);
  return pts.length <= most ? pts : Array.from({ length: most }, (_, i) => pts[Math.round(i * step)]!);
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

/** Where to put the box he types in, over the field in the picture, in window pixels. `moved` is how far the page is scrolled, in picture pixels. */
export function overField(v: View, f: WebField, moved: number, b: Box): { left: number; top: number; width: number; height: number } {
  const s = scale(b) * v.z;
  const width = clamp((f.w ?? b.pageW) * s, Math.min(150, b.stageW - 16), b.stageW - 16);
  const height = clamp(f.h * s, 44, 160);
  return {
    left: clamp((f.x ?? 0) * s - v.x, 0, b.stageW - width),
    top: (f.top ?? f.y) * s - v.y - moved * s + (f.h * s - height) / 2, width, height,
  };
}

/** The ring around the control of his step, a little outside it. */
export function ringAt(v: View, [x, top, w, h]: [number, number, number, number], moved: number, b: Box): { left: number; top: number; width: number; height: number } {
  const s = scale(b) * v.z;
  return { left: x * s - v.x - 5, top: top * s - v.y - moved * s - 5, width: w * s + 10, height: h * s + 10 };
}

const GLIDE = 325;          // ms; how long a flick takes to run out, as phones do it
const EVERY = 33;           // ms between two places told to the PC while it follows live
const NEAR = 2;             // pixels; the PC rounds, and that is not the page having moved
const RECENT = 64;          // ms; how far back the speed of a drag is measured, and so how long a resting finger still counts as moving
const STALE = 4000;         // ms; after this a picture is believed even if it does not know about the last swipe

/** How much of the window may be left without a picture while he drags. */
const EDGE = 0.15;

/**
 * The phone's own scrolling. The picture follows the finger and glides on its own; the PC is told once, when the finger
 * lifts, how far the page should go, and its next picture only corrects what is shown here. All in picture pixels.
 *
 * While there is video the PC follows instead (`follows`): `tell` gives the places as he moves, and during a glide a little ahead of
 * what is shown, so the video of a place is here by the time the glide reaches it.
 */
export class Scroller {
  /** Where the top of the window is on the page, as he sees it. */
  shown = 0;
  /** How far the picture is pulled away from its place because the page has nowhere to go. */
  pull = 0;
  /** Number of the last swipe sent. */
  k = 0;
  private base = 0;         // where the PC's window is once it has done every swipe sent
  private rest = 0;         // dragged and not sent yet
  private down = false;
  private page = '';
  private h = 1;
  private max = 0;
  private sentAt = 0;
  private speed = 0;
  private lo = 0;
  private hi = 0;
  private live = false;
  private told = 0;         // where the PC's window is once it has done everything sent, also while `base` is where a glide ends
  private mine = false;     // the page stands where he put it, not where it went by itself
  private plain = false;    // this one goes to the PC the old way, whole
  private owed = false;     // the video ended during a glide, and the PC has not heard where it ends
  private lag = 100;        // ms from telling a place to seeing it
  private probe: { k: number; at: number } | null = null;
  private trace: { at: number; y: number }[] = [];    // where the page was during the last moments of a drag
  private pace = 0;         // how fast the finger moves the page, in pixels per ms

  private in(y: number): number { return clamp(y, 0, this.max); }
  private get far(): boolean { return Math.abs(this.shown - this.in(this.base)) > 1; }
  /** Still running by itself, as opposed to waiting at the edge of what the phone holds. */
  get gliding(): boolean { return !this.down && this.far && Math.abs(this.speed) > 0.05; }
  /** Pulled past the top far enough to mean a reload. */
  get pulled(): boolean { return this.down && this.max > 0 && this.shown <= 0 && this.pull < -64; }
  get settled(): boolean { return !this.down && !this.far && this.pull === 0; }

  /** A new session: nothing sent to it yet. */
  reset(): void { Object.assign(this, { shown: 0, pull: 0, k: 0, base: 0, rest: 0, down: false, page: '', max: 0, speed: 0, told: 0, mine: false, plain: false, owed: false, probe: null, trace: [], pace: 0 }); }

  /** What the phone holds around the window, without gaps: the glide stops there until more arrives. */
  private reach(pics: Piece[]): void {
    this.lo = this.hi = this.shown + this.h / 2;
    for (let grew = true; grew;) {
      grew = false;
      for (const p of pics) {
        if (p.page !== this.page || p.y > this.hi + 2 || p.y + p.h < this.lo - 2) continue;
        if (p.y < this.lo) { this.lo = p.y; grew = true; }
        if (p.y + p.h > this.hi) { this.hi = p.y + p.h; grew = true; }
      }
    }
  }

  /** Whether the PC follows live. */
  follows(on: boolean): void {
    if (this.live === on) return;
    this.live = on;
    if (on) return;
    if (this.down) { this.rest += this.base - this.told; this.base = this.told; }
    else this.owed = this.mine && !this.plain && this.max > 0 && Math.round(this.in(this.base)) !== Math.round(this.told);
  }

  private get want(): number {
    if (this.down) {
      // Where the page will be halfway through the time the frame shows. Told where the finger is now, the PC is most of a window late in a hard flick.
      // Nothing for a slow drag, which is reading, and all of it from twice that speed on, so the lead does not come in one jump.
      const fast = Math.sign(this.pace) * Math.min(Math.abs(this.pace), Math.max(0, Math.abs(this.pace) - 0.3) * 2);
      return Math.round(this.in(this.shown + clamp(fast * Math.min(350, this.lag + EVERY / 2), -0.75 * this.h, 0.75 * this.h)));
    }
    const to = this.in(this.base);
    const lead = Math.min(350, Math.max(80, this.lag * 1.3 + 40));
    // Less than a window ahead, so there is no gap between two frames.
    const y = this.shown + clamp((to - this.shown) * (1 - Math.exp(-lead / GLIDE)), -0.75 * this.h, 0.75 * this.h);
    return Math.round(Math.abs(to - y) < 8 ? to : y);
  }

  /** Measure the drag. It is 0 again once the finger has rested for `RECENT`. */
  private clock(now: number): void {
    if (!this.down) return;
    const t = this.trace;
    // Nobody measures while the finger rests, and that time does not belong to the movement after it.
    if (this.pace === 0 && t.length > 0 && now - t.at(-1)!.at > RECENT) t.length = 0;
    t.push({ at: now, y: this.shown });
    while (t.length > 2 && t[1]!.at <= now - RECENT) t.shift();
    // The first few ms say little about the speed, so they count as 40.
    this.pace = (this.shown - t[0]!.y) / Math.max(40, now - t[0]!.at);
  }

  /** The PC does not know yet where the page should be, or that is still changing with the speed of the finger. */
  get untold(): boolean { return this.owed || (this.live && this.mine && !this.plain && this.max > 0 && ((this.down && this.pace !== 0) || this.want !== Math.round(this.told))); }

  /** The next place to tell the PC, when there is one and it is time. */
  tell(now: number): { y: number; k: number } | null {
    this.clock(now);
    if (!this.untold || (!this.owed && (now - this.sentAt < EVERY || this.want === Math.round(this.told)))) return null;
    this.told = this.owed ? Math.round(this.in(this.base)) : this.want;
    this.owed = false;
    this.sentAt = now;
    this.k += 1;
    this.probe ??= { k: this.k, at: now };
    return { y: this.told, k: this.k };
  }

  place(at: Place, pics: Piece[], now: number): void {
    const known = at.k === undefined || at.k >= this.k || now - this.sentAt > STALE;
    const still = !this.down && !this.far;
    this.h = at.h;
    this.max = Math.max(0, at.full - at.h);
    if (this.probe && (at.k ?? 0) >= this.probe.k) { this.lag += 0.3 * (Math.min(1000, now - this.probe.at) - this.lag); this.probe = null; }
    if (at.page !== this.page) {
      this.page = at.page;
      this.base = this.shown = this.told = at.y;
      this.rest = this.pull = this.speed = this.pace = 0;
      this.trace = [];
      this.mine = this.owed = false;
    } else if (known && this.live && Math.abs(at.y - this.told) <= NEAR) {
      if (this.max === 0 && !this.down) this.pull = 0;          // it is where he put it, and the glide goes on from there
    } else if (known) {
      this.base = this.down ? this.base + at.y - this.told : at.y;
      this.told = at.y;
      if (this.down) { const was = this.shown; this.follow(); this.trace.forEach((t) => { t.y += this.shown - was; }); } else { this.pull = 0; this.mine = false; if (still) this.shown = this.in(at.y); }
    }
    this.reach(pics);
    // The PC has arrived, and there are pictures missing between here and there: nothing will fill them, so go there.
    const to = this.in(this.base);
    if (!this.down && !this.live && at.k === this.k && Math.abs(at.y - to) <= NEAR && (to < this.lo - 2 || to + this.h > this.hi + 2)) {
      this.shown = to;
      this.speed = 0;
      this.reach(pics);
    }
  }

  /** New pieces arrived without the window having moved. */
  more(pics: Piece[]): void { this.reach(pics); }

  /** A finger lands. Whatever was still gliding stops there. `plain`: it may be a part of the page that scrolls, which only `scroll` does. */
  hold(plain = false): void {
    this.plain = plain;
    this.mine = true;
    this.owed = false;
    if (plain || !this.live) this.base = this.told;
    this.rest = this.shown - this.base;
    this.down = true;
    this.speed = this.pace = 0;
    this.trace = [];
  }

  move(dy: number): void { this.rest += dy; this.follow(); }

  private follow(): void {
    const y = this.base + this.rest;
    const give = EDGE * this.h;
    let to = this.in(y);
    // With no video to fill it, not far past what the phone holds, or the window is mostly empty until the PC answers.
    if (!this.live && this.hi - this.lo >= this.h) to = clamp(to, Math.min(this.shown, this.lo - give), Math.max(this.shown, this.hi - this.h + give));
    this.shown = to;
    // Nothing to scroll here may mean that a part of the page scrolls instead, so the picture gives a little.
    const most = Math.max(80, give);
    this.pull = clamp((y - this.in(y)) * (this.max > 0 ? 0.35 : 1), -most, most);
  }

  /** The finger lifts at `speed` (pixels per ms). How far the PC should scroll, or null when it is already there. */
  release(speed: number, now: number): { dy: number; k: number } | null {
    this.down = false;
    if (this.live && !this.plain && this.max > 0) {
      this.base = Math.round(this.in(Math.abs(speed) > 0.3 ? this.base + this.rest + speed * GLIDE : this.shown));
      this.rest = 0;
      this.speed = speed;
      return null;
    }
    if (Math.abs(speed) > 0.3) this.rest += speed * GLIDE;
    const dy = Math.round(this.rest);
    this.rest = 0;
    if (Math.abs(dy) <= 4) { this.shown = this.in(this.base); this.pull = 0; return null; }
    this.base = this.told = this.in(this.base + dy);
    this.speed = speed;
    this.sentAt = now;
    this.plain = true;
    this.k += 1;
    return { dy, k: this.k };
  }

  /** One step of the glide. False when there is nothing left to move for now. */
  step(ms: number, now: number): boolean {
    if (this.down) return false;
    const k = 1 - Math.exp(-ms / GLIDE);
    const to = this.in(this.base);
    const left = to - this.shown;
    // Never slower than 40 pixels a second, so the last few do not take a second to creep in.
    let next = this.shown + Math.sign(left) * Math.min(Math.abs(left), Math.max(Math.abs(left) * k, ms * 0.04));
    // It may be past the edge already, where the finger took it; it only never runs further out by itself.
    if (next > this.shown) next = Math.max(this.shown, Math.min(next, this.hi - this.h)); else next = Math.min(this.shown, Math.max(next, this.lo));
    if (to === next) next = to;
    this.speed = (next - this.shown) / Math.max(1, ms);
    const moved = next !== this.shown;
    this.shown = next;
    const held = this.max === 0 && now - this.sentAt < 1500;    // until the PC answers
    if (this.pull !== 0 && !held) this.pull = Math.abs(this.pull) < 0.5 ? 0 : this.pull * Math.exp(-ms / 80);
    return moved || this.pull !== 0;
  }
}

export function hostOf(url: string): string {
  try { return new URL(url).host.replace(/^www\./, ''); } catch { return ''; }
}
