import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { canVideo, onQuality, quality, Sheet, VideoFeed, type VideoHead } from './webvideo';
import { FakeDecoder, head } from './webvideo.fake';

beforeEach(() => { FakeDecoder.all = []; vi.stubGlobal('VideoDecoder', FakeDecoder); vi.stubGlobal('EncodedVideoChunk', class { constructor(i: object) { Object.assign(this, i); } }); });
afterEach(() => vi.unstubAllGlobals());

describe('what to ask for', () => {
  it('is the lighter picture on mobile data or when he saves data, and the full one otherwise', () => {
    const c = (o: object) => Object.assign(new EventTarget(), o);
    expect([quality(c({ type: 'cellular' })), quality(c({ type: 'wifi', saveData: true })), quality(c({ type: 'wifi' })), quality(c({})), quality(undefined)]).toEqual(['light', 'light', 'full', 'full', 'full']);
  });
  it('changes with the connection, and does without one', () => {
    const connection = Object.assign(new EventTarget(), { type: 'wifi' });
    vi.stubGlobal('navigator', { connection });
    const on = vi.fn();
    const stop = onQuality(on);
    connection.type = 'cellular';
    connection.dispatchEvent(new Event('change'));
    expect(on).toHaveBeenCalledWith('light');
    stop();
    connection.dispatchEvent(new Event('change'));
    expect(on).toHaveBeenCalledOnce();
    vi.stubGlobal('navigator', {});
    expect(() => onQuality(on)()).not.toThrow();
  });
  it('is nothing where vp8 cannot be decoded', async () => {
    expect(await canVideo()).toBe(true);
    FakeDecoder.can = false;
    expect(await canVideo()).toBe(false);
    FakeDecoder.can = true;
    vi.stubGlobal('VideoDecoder', undefined);
    expect(await canVideo()).toBe(false);
  });
});

describe('the decoder', () => {
  const D = new Uint8Array([1]);
  const make = (yes: (h: VideoHead, n: number) => boolean = () => true) => { const fail = vi.fn(); const f = new VideoFeed(yes, fail); return { f, fail, dec: FakeDecoder.all.at(-1)! }; };
  it('waits for a key frame, and keeps only the newest frame', () => {
    const { f, dec } = make();
    f.feed(head(0), 1, D);
    expect(dec.fed).toHaveLength(0);
    f.feed(head(10, { key: 1 }), 2, D);
    f.feed(head(20), 3, D);
    f.feed(head(30), 4, D);
    expect(dec.fed.map((c) => c.type)).toEqual(['key', 'delta', 'delta']);
    dec.give(); dec.give();
    expect(dec.frames.map((x) => x.closed)).toEqual([true, false]);
    const got = f.take()!;
    expect(got.head.y).toBe(20);
    expect(f.take()).toBeNull();
    dec.give();
    expect(got.frame).toMatchObject({ closed: false });       // whoever took it closes it
    f.end();
    expect(dec.frames[2]!.closed).toBe(true);
    expect(dec.state).toBe('closed');
  });
  it('closes a frame that is not to be shown', () => {
    const { f, dec } = make((_, n) => n > 5);
    f.feed(head(0, { key: 1 }), 5, D);
    dec.give();
    expect(f.waiting).toBe(false);
    expect(dec.frames[0]!.closed).toBe(true);
  });
  it('says once that it failed, and nothing after it ended', () => {
    const a = make();
    a.f.feed(head(0, { key: 1 }), 1, D);
    a.dec.init.error(new DOMException('x'));
    a.dec.init.error(new DOMException('x'));
    a.f.feed(head(0, { key: 1 }), 2, D);
    expect(a.fail).toHaveBeenCalledOnce();
    expect(a.dec.fed).toHaveLength(1);
    const b = make();
    b.f.end();
    b.dec.init.error(new DOMException('x'));
    expect(b.fail).not.toHaveBeenCalled();
    const c = make();
    c.dec.bad = true;
    c.f.feed(head(0, { key: 1 }), 1, D);
    expect(c.fail).toHaveBeenCalledOnce();
  });
});

describe('the sheet', () => {
  const make = () => {
    const calls: [string, ...number[]][] = [];
    const g = { globalCompositeOperation: '', clearRect: (...a: number[]) => calls.push(['clear', ...a]), drawImage: (what: unknown, ...a: number[]) => calls.push([what === el ? 'shift' : 'draw', ...a]) };
    const el = { width: 0, height: 0, style: {} as Record<string, string>, getContext: () => g };
    const s = new Sheet(el as unknown as HTMLCanvasElement);
    s.scale(0.5);
    return { s, el, calls, put: (y: number, more = {}, w = 780) => s.draw({ displayWidth: w } as VideoFrame, head(y, more)) };
  };
  it('draws each frame at its own place on the page and keeps what it passed', () => {
    const { s, el, calls, put } = make();
    put(0);
    put(300);
    expect(calls).toEqual([['draw', 0, 0, 780, 1200], ['draw', 0, 300, 780, 1200]]);
    expect(s.piece).toEqual([{ page: 'a', y: 0, h: 1500 }]);
    expect(el).toMatchObject({ height: 3600, style: { top: '0px', height: '1800px', display: 'block' } });
    put(3000);                                                // too far for one frame to touch the next
    expect(s.piece).toEqual([{ page: 'a', y: 3000, h: 1200 }]);
    expect(el.style.top).toBe('900px');
  });
  it('moves along with the page', () => {
    const { s, el, calls, put } = make();
    for (let y = 0; y <= 2500; y += 500) put(y);
    expect(calls.filter((c) => c[0] === 'shift')).toEqual([['shift', 0, -1300]]);
    expect(s.piece).toEqual([{ page: 'a', y: 1300, h: 2400 }]);
    expect(el.style.top).toBe('650px');
  });
  it('is as sharp as the frame, and opens for a newer still picture', () => {
    const { s, el, calls, put } = make();
    put(600, {}, 390);
    expect(el).toMatchObject({ width: 390, height: 1800, style: { top: '0px', height: '1800px' } });
    s.open('b', 600, 1200);
    s.open('a', 600, 1200);
    expect(calls.slice(1)).toEqual([['clear', 0, 300, 390, 600]]);
  });
  it('forgets what was under the window when the page changed its length, and everything with the page', () => {
    const { s, el, put } = make();
    put(0); put(600); put(100);
    expect(s.piece[0]!.h).toBe(1800);
    put(100, { full: 7000 });
    expect(s.piece).toEqual([{ page: 'a', y: 0, h: 1300 }]);
    put(0, { page: 'b', full: 1200 });
    expect([s.piece, el.height]).toEqual([[{ page: 'b', y: 0, h: 1200 }], 1200]);
    s.empty();
    expect([s.piece, el.style.display]).toEqual([[], 'none']);
  });
});
