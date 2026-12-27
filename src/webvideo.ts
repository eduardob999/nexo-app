/**
 * Live video of the PC's page: VP8 pieces that came over the direct line, decoded here and drawn at their own place on the page.
 * What the session needs (the choice of quality, the decoder) and what the picture needs (the sheet it is drawn on) are both here.
 */
import type { Place } from './websession';

export type VideoAsk = 'full' | 'light';
/** Where a video frame goes. `a`: the last thing he did that the PC has; `key`: it stands on its own; `w`: the page's width. */
export interface VideoHead extends Place { a: number; key: number; w: number }

const CONFIG: VideoDecoderConfig = { codec: 'vp8', optimizeForLatency: true };

export async function canVideo(): Promise<boolean> {
  if (typeof VideoDecoder === 'undefined') return false;
  try { return (await VideoDecoder.isConfigSupported(CONFIG)).supported === true; } catch { return false; }
}

interface Net extends EventTarget { type?: string; saveData?: boolean }
const net = () => (typeof navigator === 'undefined' ? undefined : (navigator as { connection?: Net }).connection);

/** Mobile data gets the lighter picture. A browser that does not say what it is on gets the full one. */
export const quality = (c: Net | undefined = net()): VideoAsk => (c?.type === 'cellular' || c?.saveData ? 'light' : 'full');

export function onQuality(on: (q: VideoAsk) => void): () => void {
  const c = net();
  const say = () => on(quality(c));
  c?.addEventListener?.('change', say);
  return () => c?.removeEventListener?.('change', say);
}

/** The decoder. Holds the newest frame until it is drawn and closes every other one, since open frames stop the decoder. */
export class VideoFeed {
  /** Called for each new frame to draw. */
  wake: (() => void) | undefined;
  private dec: VideoDecoder;
  private heads = new Map<number, { head: VideoHead; n: number }>();
  private next: { frame: VideoFrame; head: VideoHead } | null = null;
  private stamp = 0;
  private begun = false;
  private over = false;

  /** `onHead` says no to a frame that is not to be shown. `onFail` is called once, and not after `end`. */
  constructor(private onHead: (head: VideoHead, n: number) => boolean, private onFail: () => void) {
    this.dec = new VideoDecoder({ output: (f) => this.out(f), error: () => this.fail() });
    this.dec.configure(CONFIG);
  }

  get waiting(): boolean { return this.next !== null; }

  feed(head: VideoHead, n: number, data: Uint8Array): void {
    if (this.over || (!this.begun && !head.key)) return;
    this.begun = true;
    this.stamp += 1;
    this.heads.set(this.stamp, { head, n });
    try { this.dec.decode(new EncodedVideoChunk({ type: head.key ? 'key' : 'delta', timestamp: this.stamp, data })); } catch { this.fail(); }
  }

  private out(frame: VideoFrame): void {
    const got = this.heads.get(frame.timestamp);
    for (const t of this.heads.keys()) if (t <= frame.timestamp) this.heads.delete(t);
    if (this.over || !got || !this.onHead(got.head, got.n)) { frame.close(); return; }
    this.drop();
    this.next = { frame, head: got.head };
    this.wake?.();
  }

  /** The newest frame. Whoever takes it closes it. */
  take(): { frame: VideoFrame; head: VideoHead } | null { const f = this.next; this.next = null; return f; }
  drop(): void { this.next?.frame.close(); this.next = null; }

  private fail(): void { if (this.over) return; this.end(); this.onFail(); }

  end(): void {
    if (this.over) return;
    this.over = true;
    this.drop();
    this.heads.clear();
    if (this.dec.state !== 'closed') this.dec.close();
  }
}

const SCREENS = 3;

/**
 * The canvas the frames are drawn on: a stretch of the page three windows tall, over the still pictures. A frame changes only its
 * own place, so what he just passed is still there when he turns back, and the picture may run a little behind or ahead of the PC.
 */
export class Sheet {
  private top = 0;          // where the canvas starts on the page, and what of it is drawn, all in picture pixels of the page
  private lo = 0;
  private hi = 0;
  private s = 1;            // canvas pixels for a picture pixel: less than 1 for the light picture
  private px = 1;
  private was: VideoHead | null = null;
  private g: CanvasRenderingContext2D | null;

  constructor(private el: HTMLCanvasElement) { this.g = el.getContext('2d'); }

  get page(): string { return this.was?.page ?? ''; }
  /** What it covers, as one more piece of the page. */
  get piece(): { page: string; y: number; h: number }[] { return this.was ? [{ page: this.was.page, y: this.lo, h: this.hi - this.lo }] : []; }

  draw(frame: VideoFrame, at: VideoHead): void {
    const { g, el, was } = this;
    if (!g) return;
    const w = frame.displayWidth;
    const s = w / at.w;
    const screens = at.full > at.h + 1 ? SCREENS : 1;
    const tall = Math.round(at.h * s * screens);
    const row = (y: number) => Math.round((y - this.top) * s);
    if (!was || was.page !== at.page || el.width !== w || el.height !== tall || was.w !== at.w) {
      el.width = w;                                       // this also empties it
      el.height = tall;
      this.s = s;
      this.top = Math.max(0, at.y - (screens > 1 ? at.h : 0));
      this.lo = this.hi = at.y;
    } else if (was.k === at.k && Math.abs(was.full - at.full) > 2) {
      // The page changed its length without being scrolled, so what was under the window is no longer true.
      g.clearRect(0, row(at.y), w, tall);
      this.hi = Math.max(this.lo, Math.min(this.hi, at.y));
    }
    if (at.y < this.top || at.y + at.h > this.top + at.h * screens + 1) {
      const top = Math.max(0, at.y - (screens > 1 ? at.h : 0));
      g.globalCompositeOperation = 'copy';
      g.drawImage(el, 0, Math.round((this.top - top) * s));
      g.globalCompositeOperation = 'source-over';
      this.top = top;
      this.lo = Math.max(this.lo, top);
      this.hi = Math.min(this.hi, top + at.h * screens);
    }
    if (at.y > this.hi + 2 || at.y + at.h < this.lo - 2) { g.clearRect(0, 0, w, tall); this.lo = at.y; this.hi = at.y + at.h; }
    this.lo = Math.min(this.lo, at.y);
    this.hi = Math.max(this.hi, at.y + at.h);
    g.drawImage(frame, 0, row(at.y), w, Math.round(at.h * s));
    this.was = at;
    this.set();
  }

  /** A newer still picture shows through where it is. */
  open(page: string, y: number, h: number): void {
    if (!this.was || page !== this.was.page) return;
    const from = Math.ceil((y - this.top) * this.s);
    this.g?.clearRect(0, from, this.el.width, Math.floor((y + h - this.top) * this.s) - from);
  }

  /** Window pixels for a picture pixel. */
  scale(px: number): void { this.px = px; this.set(); }

  private set(): void {
    this.el.style.display = this.was ? 'block' : 'none';
    this.el.style.top = `${this.top * this.px}px`;
    this.el.style.height = `${(this.el.height / this.s) * this.px}px`;
  }

  /** Another page took its place. */
  empty(): void { this.was = null; this.lo = this.hi = 0; this.set(); }
}
