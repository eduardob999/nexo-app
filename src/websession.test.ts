import { afterEach, describe, expect, it, vi } from 'vitest';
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
    expect(state().pics.map((p) => [p.y, p.h])).toEqual([[0, 600], [600, 1200]]);
    await put('frame', 12, { page: 'a', y: 700, h: 600, full: 5000, k: 1 });
    expect(state().pics.map((p) => p.y)).toEqual([0, 600, 700]);
    // It grew without a swipe: something opened, so what was under the window is out of date.
    await put('frame', 13, { page: 'a', y: 700, h: 600, full: 5300, k: 1 });
    expect(state().pics.map((p) => p.y)).toEqual([0, 600, 700]);
    await put('frame', 14, { page: 'b', y: 0, h: 600, full: 600, k: 1 });
    expect(state()).toMatchObject({ at: { page: 'b' }, pics: [{ page: 'b' }] });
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
