import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LineDoc } from './webdirect';
import { FakeDecoder, head } from './webvideo.fake';
import { fit, FULL, hold, hostOf, makeKeys, openPicture, pan, Scroller, publicHalf, seal, sessionKey, showField, thin, toPage, unseal, WebSession, zoomAt, type ClientDoc, type FrameDoc, type PcDoc, type WebEvent, type WebState, overField, ringAt } from './websession';

const text = (s: string) => new TextEncoder().encode(s);
const JPG = new Uint8Array([0xff, 0xd8, 1, 2]);
const headed = (head: object) => { const h = text(JSON.stringify(head)); return new Uint8Array([h.length >> 8, h.length & 255, ...h, ...JPG]); };
const tick = () => new Promise((r) => setTimeout(r, 15));

/** The PC's side, enough of it to talk to. */
class Pc {
  doc: ClientDoc | null = null;
  writes = 0;
  on: ((d: PcDoc | null) => void) | null = null;
  onFrame: ((d: FrameDoc | null) => void) | null = null;
  onMore: ((d: FrameDoc | null) => void) | null = null;
  keys: CryptoKeyPair | null = null;
  n = 0;
  got: WebEvent[] = [];
  key!: CryptoKey;
  wire = {
    put: async (d: ClientDoc) => { this.doc = d; this.writes += 1; },
    watchPc: (on: (d: PcDoc | null) => void) => { this.on = on; return () => { this.on = null; }; },
    watchFrame: (kind: string, on: (d: FrameDoc | null) => void) => { if (kind === 'more') this.onMore = on; else this.onFrame = on; return () => {}; },
  };
  async answer(ack: number, meta: object, fresh = false) {
    const c = this.doc as ClientDoc;
    if (!this.keys || fresh) { this.keys = await makeKeys(); this.key = await sessionKey(this.keys, c.pub, c.sid); }
    this.n += 1;
    this.on?.({ sid: c.sid, pub: await publicHalf(this.keys), ack, n: this.n, d: await seal(this.key, c.sid, 'pc', this.n, text(JSON.stringify(meta))) });
    await tick();
  }
  async read() {
    const c = this.doc as ClientDoc;
    return Promise.all(c.q.map(async (i) => JSON.parse(new TextDecoder().decode(await unseal(this.key, c.sid, 'in', i.n, i.d)))));
  }
}

let live: WebSession[] = [];
afterEach(() => { live.forEach((s) => s.stop()); live = []; vi.unstubAllGlobals(); });
async function open() {
  const pc = new Pc();
  let state: WebState | null = null;
  const s = new WebSession(pc.wire, { w: 390, h: 600 }, (x) => { state = x; });
  live.push(s);
  await s.start();
  await tick();
  return { pc, s, state: () => state as unknown as WebState };
}

describe('files', () => {
  it('go in sealed pieces and come back whole', async () => {
    const { pc, s } = await open();
    const parts = new Map<string, FrameDoc>();
    Object.assign(pc.wire, { putPart: async (n: string, d: FrameDoc) => { parts.set(n, d); }, getPart: async (n: string) => parts.get(n) ?? null });
    await pc.answer(0, { tabs: [] });
    const sid = pc.doc!.sid;
    const raw = new Uint8Array(1_500_000).fill(7);
    await s.sendFiles('w1', [new File([raw], 'レポート.pdf', { type: 'application/pdf' }), new File([], 'empty.txt')]);
    await tick();
    const ev = (await pc.read()).at(-1);
    expect(ev).toMatchObject({ t: 'files', id: 'w1', files: [{ name: 'レポート.pdf', type: 'application/pdf' }, { name: 'empty.txt' }] });
    expect(ev.files.map((f: { parts: number[] }) => f.parts.length)).toEqual([3, 1]);
    const back: Uint8Array[] = [];
    for (const n of ev.files[0].parts) back.push(await unseal(pc.key, sid, 'up', n, parts.get(`up-${n}`)!.d));
    expect(back.reduce((a, b) => a + b.length, 0)).toBe(1_500_000);

    const taking = s.takeFile('f1');
    parts.set('down-90', { sid, n: 90, d: await seal(pc.key, sid, 'down', 90, text('hel')) });
    parts.set('down-91', { sid, n: 91, d: await seal(pc.key, sid, 'down', 91, text('lo')) });
    await pc.answer(ev.n ?? 9, { tabs: [], file: { id: 'f1', name: 'a.txt', size: 5, parts: [90, 91] } });
    expect(await (await taking).text()).toBe('hello');
  });
});

describe('session', () => {
  it('sends what he does sealed, once, and clears it when the PC has it', async () => {
    const { pc, s, state } = await open();
    expect(pc.doc).toMatchObject({ w: 390, h: 600, q: [] });
    await pc.answer(0, { tabs: [] });
    expect(state().phase).toBe('live');
    s.send({ t: 'type', text: 'hunter22' });
    s.send({ t: 'back' });
    await tick();
    expect(await pc.read()).toEqual([{ t: 'type', text: 'hunter22' }, { t: 'back' }]);
    expect(state().busy).toBe(true);
    const raw = pc.doc!.q.map((i) => new TextDecoder().decode(i.d)).join('');
    expect(raw).not.toContain('hunter22');
    await pc.answer(1, { tabs: [] });
    expect(state().busy).toBe(true);
    await pc.answer(2, { tabs: [], notice: 'x' });
    expect(state()).toMatchObject({ busy: false, meta: { notice: 'x' } });
    expect(pc.doc!.q).toEqual([]);
  });
  it('shows the newest picture only, also one that came before the key', async () => {
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => `blob:${Math.random()}`, revokeObjectURL: () => {} }));
    const { pc, state } = await open();
    const sid = pc.doc!.sid;
    pc.keys = await makeKeys();
    pc.key = await sessionKey(pc.keys, pc.doc!.pub, sid);
    pc.onFrame!({ sid, n: 1, d: await seal(pc.key, sid, 'frame', 1, JPG) });
    await tick();
    expect(state()?.pics ?? []).toEqual([]);
    pc.n = 1;
    await pc.answer(0, { tabs: [] });
    // On a busy PC opening the seals takes longer than one tick.
    await vi.waitFor(() => expect(state()?.pics).toHaveLength(1), { timeout: 3000 });
    const first = state().pics;
    expect(first).toMatchObject([{ url: expect.stringMatching(/^blob:/), y: 0, h: 600 }]);
    expect(state().at).toMatchObject({ y: 0, h: 600, full: 600 });
    pc.onFrame!({ sid, n: 1, d: new Uint8Array(40) });
    pc.onFrame!({ sid, n: 9, d: new Uint8Array(40) });
    await tick();
    expect(state().pics).toBe(first);
  });
  it('puts each piece where it belongs, and waits with the screens below until the page itself is there', async () => {
    // Decrypting takes longer than a tick on a busy computer.
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => `blob:${Math.random()}`, revokeObjectURL: () => {} }));
    const { pc, state } = await open();
    await pc.answer(0, { tabs: [] });
    const sid = pc.doc!.sid;
    const put = async (kind: 'frame' | 'more', n: number, head: object) => {
      (kind === 'more' ? pc.onMore : pc.onFrame)!({ sid, n, d: await seal(pc.key, sid, kind, n, headed(head)) });
      await tick();
    };
    await put('more', 11, { page: 'a', y: 600, h: 1200, full: 5000, k: 0 });
    expect(state().pics).toEqual([]);
    await put('frame', 10, { page: 'a', y: 0, h: 600, full: 5000, k: 0 });
    await vi.waitFor(() => expect(state().pics.map((p) => [p.y, p.h])).toEqual([[0, 600], [600, 1200]]));
    await put('frame', 12, { page: 'a', y: 700, h: 600, full: 5000, k: 1 });
    await vi.waitFor(() => expect(state().pics.map((p) => p.y)).toEqual([0, 600, 700]));
    // It grew without a swipe: something opened, so what was under the window is out of date.
    await put('frame', 13, { page: 'a', y: 700, h: 600, full: 5300, k: 1 });
    await vi.waitFor(() => expect(state().pics.map((p) => p.y)).toEqual([0, 600, 700]));
    await put('frame', 14, { page: 'b', y: 0, h: 600, full: 600, k: 1 });
    await vi.waitFor(() => expect(state()).toMatchObject({ at: { page: 'b' }, pics: [{ page: 'b' }] }));
  });
  it('drops waiting input when the PC restarted, and carries on', async () => {
    const { pc, s, state } = await open();
    await pc.answer(0, { tabs: [] });
    s.send({ t: 'back' });
    await tick();
    await pc.answer(0, { tabs: [] }, true);
    // Decrypting takes longer than a tick on a busy computer.
    await vi.waitFor(() => expect(state()).toMatchObject({ phase: 'live', busy: false }));
    s.send({ t: 'reload' });
    await tick();
    expect(await pc.read()).toEqual([{ t: 'reload' }]);
  });
  it('steps aside for another device, and says when the PC ended the session', async () => {
    const a = await open();
    await a.pc.answer(0, { tabs: [] });
    a.pc.on!({ sid: 'other', pub: 'x', ack: 0, n: 1, d: new Uint8Array() });
    await tick();
    expect(a.state().phase).toBe('elsewhere');
    const writes = a.pc.writes;
    a.s.stop();
    await tick();
    expect(a.pc.writes).toBe(writes);
    const b = await open();
    const lost = vi.fn();
    b.s.onLost = lost;
    b.pc.on!(null);
    await tick();
    expect(lost).not.toHaveBeenCalled();
    await b.pc.answer(0, { tabs: [] });
    b.pc.on!(null);
    await tick();
    expect(lost).toHaveBeenCalledOnce();
  });
  it('says goodbye with nothing left behind', async () => {
    const { pc, s } = await open();
    await pc.answer(0, { tabs: [] });
    s.send({ t: 'type', text: 'a' });
    await tick();
    s.stop();
    await tick();
    expect(pc.doc).toMatchObject({ closed: true, q: [] });
  });
});

describe('picture', () => {
  const b = { stageW: 390, stageH: 600, pageW: 390, pageH: 600 };
  it('scrolls the page when the picture itself has nowhere to go', () => {
    expect(pan(FULL, 0, 120, b)).toEqual({ view: FULL, rest: 120 });
    const short = { ...b, stageH: 300 };
    expect(pan(FULL, 0, 120, short)).toEqual({ view: { z: 1, x: 0, y: 120 }, rest: 0 });
    expect(pan({ z: 1, x: 0, y: 250 }, 0, 120, short)).toEqual({ view: { z: 1, x: 0, y: 300 }, rest: 70 });
  });
  it('maps a tap back to the page', () => {
    expect(toPage(FULL, 100, 200, b)).toEqual({ x: 100, y: 200 });
    expect(toPage({ z: 2, x: 100, y: 50 }, 100, 50, b)).toEqual({ x: 100, y: 50 });
    expect(toPage(FULL, 100, 200, { ...b, pageW: 780, pageH: 1200 })).toEqual({ x: 200, y: 400 });
    expect(toPage(FULL, 100, 620, b)).toBeNull();
  });
  it('zooms around the fingers and stays inside', () => {
    const v = zoomAt(FULL, 2, 100, 200, b);
    expect(toPage(v, 100, 200, b)).toEqual({ x: 100, y: 200 });
    expect(fit({ z: 9, x: -5, y: 9999 }, b)).toEqual({ z: 4, x: 0, y: 1800 });
  });
  it('keeps the field above the keyboard', () => {
    const short = { ...b, stageH: 200 };
    const v = showField(FULL, { y: 500, h: 40 }, short);
    expect(500 - v.y).toBeGreaterThan(0);
    expect(540 - v.y).toBeLessThan(200);
    expect(showField(FULL, { y: 50, h: 40 }, short)).toEqual(FULL);
  });
  it('names the site', () => {
    expect([hostOf('https://www.example.org/a'), hostOf('')]).toEqual(['example.org', '']);
  });
});

describe('pieces of the page', () => {
  it('reads the place, and a picture without one', () => {
    const raw = openPicture(headed({ page: 'a', y: 3, h: 4, full: 5, k: 1 }) as Uint8Array<ArrayBuffer>);
    expect(raw).toEqual({ at: { page: 'a', y: 3, h: 4, full: 5, k: 1 }, jpg: JPG });
    expect(openPicture(JPG as Uint8Array<ArrayBuffer>)).toEqual({ at: null, jpg: JPG });
  });
  it('drops what a new piece covers and what belongs to another page', () => {
    const p = (page: string, y: number, h: number) => ({ url: `${page}${y}`, page, y, h });
    expect(hold([p('a', 0, 600), p('a', 600, 1200), p('b', 0, 600)], p('a', 600, 1200)).map((x) => x.url)).toEqual(['a0', 'a600']);
    let all = [p('a', 0, 600)];
    for (let i = 1; i < 20; i += 1) all = hold(all, p('a', i * 600, 600));
    expect(all).toHaveLength(8);
  });
});

describe('scrolling on the phone', () => {
  const at = (y: number, k: number, more = {}) => ({ page: 'a', y, h: 600, full: 5000, k, ...more });
  const pic = (y: number, h: number) => ({ url: `${y}`, page: 'a', y, h });
  const held = [pic(0, 600), pic(600, 1200)];
  const start = () => { const s = new Scroller(); s.place(at(0, 0), held, 0); return s; };
  const glide = (s: Scroller, now: number) => { let n = 0; while (s.step(16, now + n * 16) && n < 500) n += 1; return n; };

  it('follows the finger at once and tells the PC when it lifts', () => {
    const s = start();
    s.hold();
    s.move(120);
    expect(s.shown).toBe(120);
    expect(s.release(0, 0)).toEqual({ dy: 120, k: 1 });
    expect(s.shown).toBe(120);
    expect(s.settled).toBe(true);
  });
  it('glides on after a flick, slowing down, to where the PC was told to go', () => {
    const s = start();
    s.hold();
    s.move(100);
    expect(s.release(2, 0)).toEqual({ dy: 750, k: 1 });
    s.step(16, 16);
    expect(s.shown - 100).toBeGreaterThan(20);
    expect(s.gliding).toBe(true);
    expect(glide(s, 16)).toBeLessThan(200);
    expect(s.shown).toBe(750);
  });
  it('does not jump back for a picture taken before the swipe', () => {
    const s = start();
    s.hold(); s.move(300); s.release(0, 0);
    s.place(at(0, 0), held, 100);
    expect(s.shown).toBe(300);
    s.place(at(300, 1), held, 200);
    expect(s.shown).toBe(300);
    s.place(at(0, 0), held, 9000);
    expect(s.shown).toBe(0);
  });
  it('waits at the edge of what it holds and goes on when more comes', () => {
    const s = start();
    s.hold(); s.move(400); s.release(6, 0);
    glide(s, 0);
    expect(s.shown).toBe(1200);
    expect(s.gliding).toBe(false);
    s.place(at(2350, 1), [...held, pic(2350, 600)], 300);
    s.more([...held, pic(2350, 600), pic(1800, 600)]);
    glide(s, 300);
    expect(s.shown).toBe(2350);
  });
  it('stops under a finger and corrects the PC', () => {
    const s = start();
    s.hold(); s.move(100); s.release(2, 0);
    s.step(16, 16); s.step(16, 32);
    const there = s.shown;
    s.hold();
    const back = s.release(0, 48);
    expect(back).toEqual({ dy: Math.round(there - 750), k: 2 });
    expect(Math.abs(s.shown - there)).toBeLessThan(1);
  });
  it('does not leave the window mostly empty while it waits for the PC', () => {
    const s = start();                       // holds the first 1800 pixels of the page
    s.hold(); s.move(3000);
    expect(s.shown).toBe(1290);              // the end of what it holds, and no more than 15% of the window past it
    s.release(0, 0);
    s.place(at(0, 1, { full: 600, page: 'b' }), [], 0);
    s.hold(); s.move(900);
    expect([s.shown, s.pull]).toEqual([0, 90]);
  });
  it('goes no further than the page, and gives way where nothing scrolls', () => {
    const s = start();
    s.hold(); s.move(-100);
    expect([s.shown, s.pull]).toEqual([0, -35]);
    s.release(0, 0);
    glide(s, 0);
    expect(s.pull).toBe(0);
    s.place(at(0, 1, { full: 600, page: 'b' }), [], 0);
    s.hold(); s.move(80);
    expect([s.shown, s.pull]).toEqual([0, 80]);
    s.release(0, 0);
    s.step(16, 16);
    expect(s.pull).toBe(80);
    s.place(at(0, 2, { full: 600, page: 'b' }), [], 200);
    expect(s.pull).toBe(0);
  });
  it('follows the PC when the page moves by itself, and starts over on a new page', () => {
    const s = start();
    s.place(at(900, 0), held, 10);
    expect(s.shown).toBe(900);
    s.place(at(0, 0, { page: 'c' }), [], 20);
    expect(s.shown).toBe(0);
    s.reset();
    expect(s.k).toBe(0);
  });
});

describe('scrolling while the PC follows live', () => {
  const at = (y: number, k: number, more = {}) => ({ page: 'a', y, h: 600, full: 5000, k, ...more });
  /** A PC that shows each place `late` frames after it was told, and what he sees in each frame. */
  const run = (late: number, held = [{ page: 'a', y: 0, h: 600 }]) => {
    const s = new Scroller();
    s.place(at(0, 0), held, 0);
    s.follows(true);
    const way: { y: number; k: number; due: number }[] = [];
    let now = 0;
    let lo = 0;
    let hi = 600;
    let pc = at(0, 0);
    const seen: number[] = [];
    const told: { y: number; k: number }[] = [];
    const frame = (dy?: number) => {
      now += 16;
      while (way[0] && way[0].due <= now) { const g = way.shift()!; pc = at(g.y, g.k); lo = Math.min(lo, g.y); hi = Math.max(hi, g.y + 600); }
      if (dy !== undefined) s.move(dy);
      s.place(pc, [{ page: 'a', y: lo, h: hi - lo }], now);
      s.step(16, now);
      const go = s.tell(now);
      if (go) { told.push(go); way.push({ ...go, due: now + late * 16 }); }
      seen.push(s.shown);
    };
    return { s, frame, seen, told, pc: () => pc, now: () => now };
  };
  const rises = (v: number[]) => v.every((y, i) => i === 0 || y >= v[i - 1]!);

  it('tells the PC the places during the drag, with no jump back for late frames', () => {
    const r = run(8);
    r.s.hold();
    for (let i = 0; i < 40; i += 1) r.frame(10);
    expect(r.s.shown).toBe(400);
    expect(rises(r.seen)).toBe(true);
    expect(r.told.length).toBeGreaterThan(10);
    expect(r.told.length).toBeLessThan(22);                     // 640 ms, at most 30 a second
    expect(r.told.map((t) => t.k)).toEqual(r.told.map((_, i) => i + 1));
    expect(r.s.release(0, r.now())).toBeNull();
    for (let i = 0; i < 20; i += 1) r.frame();
    expect([r.s.shown, r.pc().y, r.s.untold]).toEqual([400, 400, false]);
  });
  it('glides past what the phone held, and both end exactly at the same place', () => {
    for (const late of [1, 4, 8, 15]) {
      const r = run(late);
      r.s.hold();
      for (let i = 0; i < 10; i += 1) r.frame(20);
      expect(r.s.release(4, r.now())).toBeNull();
      for (let i = 0; i < 250; i += 1) r.frame();
      expect(rises(r.seen)).toBe(true);
      expect([r.s.shown, r.pc().y, r.told.at(-1)!.y, r.s.untold]).toEqual([1500, 1500, 1500, false]);
    }
  });
  it('comes to rest where a finger stops the glide, and takes the PC back there', () => {
    const r = run(5);
    r.s.hold(); r.frame(200); r.s.release(4, r.now());
    for (let i = 0; i < 12; i += 1) r.frame();
    const there = r.s.shown;
    expect(r.s.gliding).toBe(true);
    r.s.hold();
    r.s.release(0, r.now());
    for (let i = 0; i < 30; i += 1) r.frame();
    expect([r.s.shown, r.pc().y]).toEqual([Math.round(there), Math.round(there)]);
  });
  it('gives in when the page goes elsewhere by itself, without arguing', () => {
    const r = run(2);
    r.s.hold(); r.frame(200); r.s.release(0, r.now());
    for (let i = 0; i < 10; i += 1) r.frame();
    const n = r.told.length;
    r.s.place(at(0, r.s.k), [], r.now() + 16);
    expect([r.s.shown, r.s.untold, r.s.tell(9999)]).toEqual([0, false, null]);
    expect(r.told.length).toBe(n);
  });
  /** The part of the window that is grey, with the PC's windows at these places. */
  const grey = (shown: number, tops: number[]) => {
    let y = shown;
    let bare = 0;
    for (const top of [...tops].sort((a, b) => a - b)) {
      if (top + 600 <= y) continue;
      bare += Math.max(0, Math.min(top, shown + 600) - y);
      y = Math.max(y, Math.min(top + 600, shown + 600));
    }
    return (bare + shown + 600 - y) / 600;
  };
  /** The mean grey while `dys` are dragged: as it is, and as it was with the PC told only where the finger is. */
  const drags = (late: number, dys: number[]) => {
    const r = run(late);
    r.s.hold();
    const tops = [0];
    let is = 0;
    let was = 0;
    dys.forEach((dy, i) => {
      r.frame(dy);
      if (!tops.includes(r.pc().y)) tops.push(r.pc().y);
      is += grey(r.s.shown, tops) / dys.length;
      was += grey(r.s.shown, [0, ...r.seen.slice(0, Math.max(0, i + 1 - late))]) / dys.length;
    });
    return { r, is, was };
  };
  it('keeps the window covered during a hard drag, by telling the PC where the finger is going', () => {
    const { r, is, was } = drags(5, Array.from({ length: 40 }, () => 64));
    expect(was).toBeGreaterThan(0.4);
    expect(is).toBeLessThan(was / 3);                           // most of what is left is the wait for the first frame
    expect(r.told.every((t, i) => i === 0 || t.y - r.told[i - 1]!.y < 600)).toBe(true);    // no gap between two frames
    const up = run(5);
    up.s.hold(); up.frame(3000);
    for (let i = 0; i < 10; i += 1) up.frame();
    for (let i = 0; i < 30; i += 1) up.frame(-50);
    expect(up.told.at(-1)!.y).toBeLessThan(up.s.shown - 200);
    for (let i = 0; i < 60; i += 1) up.frame(-50);
    expect(up.told.at(-1)!.y).toBe(0);                          // and never past the edge of the page
  });
  it('does not lead a slow drag', () => {
    const r = run(5);
    r.s.hold();
    r.frame(12);                                                // what it takes to count as a drag comes at once
    for (let i = 0; i < 60; i += 1) { const n = r.told.length; r.frame(i % 2 ? 5 : 3); if (r.told.length > n) expect(r.told.at(-1)!.y).toBe(r.s.shown); }
    expect(r.told.length).toBeGreaterThan(15);
  });
  it('has the PC exactly at the finger once it rests, and then has nothing more to say', () => {
    const { r } = drags(5, Array.from({ length: 12 }, () => 40.3));
    expect(r.told.at(-1)!.y).toBeGreaterThan(r.s.shown + 100);
    for (let i = 0; i < 20; i += 1) r.frame();
    expect([r.told.at(-1)!.y, r.pc().y, r.s.untold]).toEqual([484, 484, false]);
    const n = r.told.length;
    for (let i = 0; i < 20; i += 1) r.frame();
    expect(r.told.length).toBe(n);
    expect(r.s.shown).toBeCloseTo(483.6);
  });
  it('turns with the finger, and the page never leaves it', () => {
    const { r } = drags(5, Array.from({ length: 25 }, () => 50));
    let y = r.s.shown;
    const n = r.told.length;
    for (let i = 0; i < 12; i += 1) { r.frame(-50); y -= 50; expect(r.s.shown).toBe(y); }
    const back = r.told.slice(n).map((t) => t.y);
    expect(back.every((v, i) => i === 0 || v < back[i - 1]!)).toBe(true);
    expect(back.at(-1)).toBeLessThan(y - 200);
    expect(back.every((v, i) => Math.abs(v - (i ? back[i - 1]! : r.told[n - 1]!.y)) < 600)).toBe(true);
    r.s.follows(false);
    r.s.move(-7);
    expect(r.s.shown).toBe(y - 7);
    expect(r.s.untold).toBe(false);
  });
  it('goes the old way where the page has nowhere to scroll, or a part of it may', () => {
    const s = new Scroller();
    s.place(at(0, 0, { full: 600 }), [], 0);
    s.follows(true);
    s.hold(); s.move(80);
    expect(s.tell(100)).toBeNull();
    expect(s.release(0, 100)).toEqual({ dy: 80, k: 1 });
    s.place(at(0, 1, { page: 'b' }), [], 200);
    s.hold(true); s.move(90);
    expect(s.tell(300)).toBeNull();
    expect(s.release(0, 300)).toEqual({ dy: 90, k: 2 });
    expect(s.tell(400)).toBeNull();
  });
  it('goes on the old way when the video ends, wherever that finds it', () => {
    const r = run(3);
    r.s.hold();
    for (let i = 0; i < 6; i += 1) r.frame(50);
    const told = r.told.at(-1)!.y;
    r.s.follows(false);
    r.s.move(40);
    expect(r.s.shown).toBe(340);
    expect(r.s.release(0, r.now())).toMatchObject({ dy: 340 - told });
    const g = run(3);
    g.s.hold(); g.frame(200); g.s.release(4, g.now()); g.frame(); g.frame();
    g.s.follows(false);
    expect(g.s.tell(g.now())).toMatchObject({ y: 1500 });
    expect(g.s.tell(g.now() + 99)).toBeNull();
  });
});

describe('video', () => {
  const put = async (pc: Pc, on: (d: LineDoc) => void, k: 'video' | 'frame', n: number, h: object) => {
    const sid = pc.doc!.sid;
    on({ sid, n, k, d: await seal(pc.key, sid, k, n, headed(h)) } as LineDoc);
    await tick();
  };
  const start = async (can = true) => {
    FakeDecoder.all = [];
    if (can) vi.stubGlobal('VideoDecoder', FakeDecoder);
    vi.stubGlobal('EncodedVideoChunk', class { constructor(i: object) { Object.assign(this, i); } });
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => `blob:${Math.random()}`, revokeObjectURL: () => {} }));
    const pc = new Pc();
    const line = { open: false, offer: async () => '', accept: async () => {}, put: (d: ClientDoc) => { pc.doc = d; return line.open; }, end: () => { if (line.open) { line.open = false; change(false); } } };
    let on: (d: LineDoc) => void = () => {};
    let change: (o: boolean) => void = () => {};
    Object.assign(pc.wire, { line: (a: typeof on, b: typeof change) => { on = a; change = b; return line; } });
    let state = null as unknown as WebState;
    const said: WebState[] = [];
    const s = new WebSession(pc.wire, { w: 390, h: 600 }, (x) => { state = x; said.push(x); });
    live.push(s);
    await s.start();
    await tick();
    await pc.answer(0, { tabs: [], line: 1 });
    await vi.waitFor(() => expect(state?.phase).toBe('live'));
    line.open = true;
    change(true);
    await tick();
    await put(pc, on, 'frame', 10, { page: 'a', y: 0, h: 600, full: 5000, k: 0 });
    return { pc, s, line, state: () => state, said, frame: (n: number, h: object) => put(pc, on, 'frame', n, h), film: (n: number, h: object) => put(pc, on, 'video', n, h), dec: () => FakeDecoder.all.at(-1)! };
  };

  it('is asked for only where it can be shown', async () => {
    expect((await start(false)).pc.doc).not.toHaveProperty('video');
    expect((await start()).pc.doc).toMatchObject({ video: 'full' });
  });
  it('shows over an older still picture, and gives way to a newer one', async () => {
    const t = await start();
    await t.film(11, head(0, { key: 1, h: 600, full: 5000 }));
    expect(t.state().video).toBeFalsy();                        // not before there is a frame
    t.dec().give();
    expect(t.state().video?.waiting).toBe(true);
    await t.film(12, head(300, { h: 600, full: 5000, k: 1 }));
    const n = t.said.length;
    t.dec().give();
    expect(t.said.length).toBe(n);                              // a frame alone does not draw the tab again
    expect(t.state().video!.take()!.head.y).toBe(300);
    await t.frame(9, { page: 'a', y: 0, h: 600, full: 5000, k: 0 });
    expect(t.state().pics).toHaveLength(1);
    await t.film(13, head(310, { h: 600, full: 5000, k: 1 }));
    t.dec().give();
    await t.frame(15, { page: 'a', y: 310, h: 600, full: 5000, k: 1 });
    expect(t.state()).toMatchObject({ at: { y: 310 }, pics: [{ y: 0 }, { y: 310 }] });
    expect(t.state().video!.waiting).toBe(false);
    await t.film(14, head(311, { h: 600, full: 5000, k: 1 }));
    t.dec().give();
    expect(t.state().video!.waiting).toBe(false);               // older than the picture that shows
  });
  it('takes a new page from the video at once', async () => {
    const t = await start();
    await t.film(11, head(0, { key: 1, h: 600, page: 'b', full: 600 }));
    t.dec().give();
    expect(t.state()).toMatchObject({ at: { page: 'b' }, pics: [] });
  });
  it('knows from the picture that the PC has what he did, and does not call a scroll waiting', async () => {
    const t = await start();
    t.s.send({ t: 'back' });
    await tick();
    expect(t.state().busy).toBe(true);
    t.s.send({ t: 'to', y: 40, k: 1 });
    await tick();
    expect(await t.pc.read()).toMatchObject([{ t: 'rtc' }, { t: 'back' }, { t: 'to', y: 40, k: 1 }]);
    await t.film(11, head(0, { key: 1, a: 2 }));
    expect(t.state().busy).toBe(false);
    await t.film(12, head(0, { a: 3 }));
    expect(t.pc.doc!.q).toEqual([]);
  });
  it('goes back to still pictures after an error, and does not ask again', async () => {
    const t = await start();
    await t.film(11, head(0, { key: 1, h: 600, full: 5000 }));
    t.dec().give();
    t.dec().init.error(new DOMException('x'));
    expect(t.state().video).toBeNull();
    expect(t.state().pics).toHaveLength(1);
    expect(t.pc.doc).not.toHaveProperty('video');
    await t.film(12, head(0, { key: 1 }));
    expect(FakeDecoder.all).toHaveLength(1);
    await t.frame(13, { page: 'a', y: 20, h: 600, full: 5000, k: 0 });
    expect(t.state().at!.y).toBe(20);
  });
  it('ends with the line, and still asks for the next one', async () => {
    const t = await start();
    await t.film(11, head(0, { key: 1 }));
    t.dec().give();
    t.line.end();
    await tick();
    expect(t.state()).toMatchObject({ video: null, direct: false });
    expect(t.dec().state).toBe('closed');
    expect(t.pc.doc).toMatchObject({ video: 'full' });
    await t.film(12, head(0, { key: 1 }));                      // what was still on its way when it closed
    expect(FakeDecoder.all).toHaveLength(1);
  });
});

describe('the box over a field', () => {
  const b = { stageW: 390, stageH: 600, pageW: 390, pageH: 600 };
  const f = { kind: 'text' as const, label: 'x', x: 16, w: 200, y: 100, top: 900, h: 44 };
  it('sits on the field, wherever the page is scrolled', () => {
    expect(overField(FULL, f, 800, b)).toEqual({ left: 16, top: 100, width: 200, height: 44 });
  });
  it('rings the control of a step wherever the page stands', () => {
    expect(ringAt(FULL, [10, 900, 100, 40], 800, b)).toEqual({ left: 5, top: 95, width: 110, height: 50 });
  });
  it('is wide and tall enough to use over a small one, and stays inside', () => {
    expect(overField(FULL, { ...f, x: 370, w: 12, h: 14 }, 800, b)).toEqual({ left: 240, top: 85, width: 150, height: 44 });
  });
});

describe('a drag sent whole', () => {
  it('keeps its first and last point and is never too long', () => {
    const pts = Array.from({ length: 1000 }, (_, i) => i);
    const out = thin(pts);
    expect(out.length).toBe(180);
    expect([out[0], out.at(-1)]).toEqual([0, 999]);
    expect(thin([1, 2])).toEqual([1, 2]);
  });
});
