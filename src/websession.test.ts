import { afterEach, describe, expect, it, vi } from 'vitest';
import { fit, FULL, hostOf, makeKeys, pan, publicHalf, seal, sessionKey, showField, toPage, unseal, WebSession, zoomAt, type ClientDoc, type FrameDoc, type PcDoc, type WebEvent, type WebState } from './websession';

const text = (s: string) => new TextEncoder().encode(s);
const tick = () => new Promise((r) => setTimeout(r, 15));

/** The PC's side, enough of it to talk to. */
class Pc {
  doc: ClientDoc | null = null;
  writes = 0;
  on: ((d: PcDoc | null) => void) | null = null;
  onFrame: ((d: FrameDoc | null) => void) | null = null;
  keys: CryptoKeyPair | null = null;
  n = 0;
  got: WebEvent[] = [];
  key!: CryptoKey;
  wire = {
    put: async (d: ClientDoc) => { this.doc = d; this.writes += 1; },
    watchPc: (on: (d: PcDoc | null) => void) => { this.on = on; return () => { this.on = null; }; },
    watchFrame: (on: (d: FrameDoc | null) => void) => { this.onFrame = on; return () => { this.onFrame = null; }; },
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
    pc.onFrame!({ sid, n: 1, d: await seal(pc.key, sid, 'frame', 1, text('jpg')) });
    await tick();
    expect(state()?.frame ?? null).toBeNull();
    pc.n = 1;
    await pc.answer(0, { tabs: [] });
    const first = state().frame;
    expect(first).toMatch(/^blob:/);
    pc.onFrame!({ sid, n: 1, d: new Uint8Array(40) });
    pc.onFrame!({ sid, n: 9, d: new Uint8Array(40) });
    await tick();
    expect(state().frame).toBe(first);
  });
  it('drops waiting input when the PC restarted, and carries on', async () => {
    const { pc, s, state } = await open();
    await pc.answer(0, { tabs: [] });
    s.send({ t: 'back' });
    await tick();
    await pc.answer(0, { tabs: [] }, true);
    expect(state()).toMatchObject({ phase: 'live', busy: false });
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
