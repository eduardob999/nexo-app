import type { VideoHead } from './webvideo';

/** A decoder for the tests: it gives a frame when told to. */
export class FakeDecoder {
  static all: FakeDecoder[] = [];
  static can = true;
  static isConfigSupported = async () => ({ supported: FakeDecoder.can });
  state = 'unconfigured';
  bad = false;
  fed: { type: string; timestamp: number }[] = [];
  frames: { timestamp: number; closed: boolean; close: () => void }[] = [];
  constructor(public init: { output: (f: unknown) => void; error: (e: DOMException) => void }) { FakeDecoder.all.push(this); }
  configure() { this.state = 'configured'; }
  decode(c: { type: string; timestamp: number }) { if (this.bad) throw new Error('bad'); this.fed.push(c); }
  give() {
    const f = { timestamp: this.fed[this.frames.length]!.timestamp, closed: false, close() { this.closed = true; } };
    this.frames.push(f);
    this.init.output(f);
  }
  close() { this.state = 'closed'; }
}
export const head = (y: number, more: Partial<VideoHead> = {}): VideoHead => ({ page: 'a', y, h: 1200, full: 6000, k: y, a: 0, key: 0, w: 780, ...more });
