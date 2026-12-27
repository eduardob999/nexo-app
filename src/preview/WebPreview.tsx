import { useEffect, useRef, useState } from 'react';
import type { ChatMsg } from '../chatlogic';
import { WebView } from '../Web';
import { hold, makeKeys, publicHalf, seal, sessionKey, unseal, WebSession, type ClientDoc, type Pic, type Place, type WebEvent, type WebMeta, type WebState, type Wire } from '../websession';
import type { LineDoc } from '../webdirect';

/** An invented page, drawn here, so the preview needs no PC and no session. */
const PAGE = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="780" height="1300" viewBox="0 0 390 650" font-family="sans-serif">
<rect width="390" height="650" fill="#fff"/><rect width="390" height="56" fill="#1d5a85"/><text x="16" y="35" fill="#fff" font-size="20">Example Library</text>
<text x="16" y="110" font-size="24">Sign in</text><text x="16" y="150" font-size="14">Card number</text><rect x="16" y="160" width="358" height="44" fill="none" stroke="#999"/>
<text x="28" y="188" font-size="16">1234</text><text x="16" y="450" font-size="14">Password</text><rect x="16" y="460" width="358" height="44" fill="none" stroke="#1d5a85" stroke-width="2"/>
<rect x="16" y="530" width="120" height="44" fill="#1d5a85"/><text x="50" y="558" fill="#fff" font-size="16">Sign in</text></svg>`)}`;

/** A long invented page, cut the way the PC cuts it, for trying the scrolling: `web-scroll` answers a swipe after 0.7 s. */
const LONG = 6500;
const slice = (y: number, h: number): Pic => ({
  page: 'long', y, h, url: `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="780" height="${h * 2}" viewBox="0 ${y} 390 ${h}" font-family="sans-serif">
<rect y="${y}" width="390" height="${h}" fill="#fff"/>${Array.from({ length: LONG / 100 }, (_, i) => `<rect x="16" y="${i * 100 + 12}" width="76" height="76" rx="8" fill="hsl(${i * 37} 45% 70%)"/><text x="108" y="${i * 100 + 42}" font-size="18">Item ${i + 1}</text><text x="108" y="${i * 100 + 68}" font-size="14" fill="#555">A line about this item in the list</text>`).join('')}</svg>`)}` });

function ScrollPreview({ base }: { base: WebMeta }) {
  const first: Place = { page: 'long', y: 0, h: 650, full: LONG, k: 0 };
  const [state, setState] = useState<WebState>({ phase: 'live', meta: base, at: first, pics: [slice(0, 650), slice(650, 1300)], busy: false });
  const y = useRef(0);
  const send = (ev: WebEvent) => {
    if (ev.t !== 'scroll') return;
    y.current = Math.min(LONG - 650, Math.max(0, y.current + ev.dy));
    const at: Place = { ...first, y: y.current, k: ev.k ?? 0 };
    setTimeout(() => setState((s) => ({ ...s, at, pics: hold(s.pics, slice(at.y, 650)) })), 700);
    setTimeout(() => setState((s) => ({ ...s, pics: hold(s.pics, slice(at.y + 650, Math.min(1300, Math.max(1, LONG - at.y - 650)))) })), 900);
  };
  return <WebView state={state} send={send} onSize={() => {}} onRetry={() => {}} msgs={MSGS} onSay={() => {}} chatOpen={false} onChat={() => {}} />;
}

/**
 * `web-video`: the real session against a PC invented here, which films the long page as the real one does. `webPc.delay` is the way
 * there and back in ms, `webPc.fail()` sends it a piece that cannot be decoded, and `webPc.cut()` closes the line.
 */
class VideoPc {
  delay = 80;
  mute = false;
  y = 0;
  got: WebEvent[] = [];
  private k = 0;
  private ack = 0;
  private n = 0;
  private f = 0;
  private stillAt = 0;
  private shot = '';
  private client: ClientDoc | null = null;
  private keys: CryptoKeyPair | null = null;
  private key: CryptoKey | null = null;
  private out: ((d: LineDoc) => void) | null = null;
  private open: ((open: boolean) => void) | null = null;
  private pcDoc: Parameters<Wire['watchPc']>[0] = () => {};
  private enc: VideoEncoder | null = null;
  private g = new OffscreenCanvas(780, 1300).getContext('2d')!;
  private timer = 0;
  private asked = '';
  private chain = Promise.resolve();

  wire: Wire = {
    put: async (d) => { void this.hear(d); },
    watchPc: (on) => { this.pcDoc = on; return () => { window.clearInterval(this.timer); }; },
    watchFrame: () => () => {},
    line: (on, change) => {
      const line = {
        open: false, accept: async () => {}, put: (d: ClientDoc) => { if (line.open) setTimeout(() => void this.hear(d), this.delay / 2); return line.open; },
        end: () => { if (line.open) { line.open = false; this.out = null; this.enc = null; change(false); } },
        offer: async () => { setTimeout(() => { line.open = true; this.out = on; change(true); this.shot = ''; }, 100); return 'x'; },
      };
      this.open = () => line.end();
      return line;
    },
  };
  cut() { this.open?.(false); }
  fail() { void this.give('video', { ...this.place(), a: this.ack, key: 1, w: 780 }, new Uint8Array(30).fill(255)); }

  private async hear(d: ClientDoc) {
    this.client = d;
    if (!this.keys) {
      this.keys = await makeKeys();
      this.key = await sessionKey(this.keys, d.pub, d.sid);
      this.timer = window.setInterval(() => this.film(), 22);
      await this.say();
    }
    if (d.video !== this.asked) { this.asked = d.video ?? ''; this.enc = null; this.shot = ''; }
    this.chain = this.chain.then(async () => {
      for (const i of d.q) {
        if (i.n <= this.ack || !this.key) continue;
        const ev = JSON.parse(new TextDecoder().decode(await unseal(this.key, d.sid, 'in', i.n, i.d))) as WebEvent;
        this.ack = i.n;
        this.got.push(ev);
        if (ev.t === 'to') { this.y = ev.y; this.k = ev.k; }
        if (ev.t === 'scroll') { this.y += ev.dy; this.k = ev.k ?? this.k; }
        this.y = Math.min(LONG * 2 - 1300, Math.max(0, this.y));
      }
    });
  }
  private async say() {
    this.n += 1;
    const c = this.client!;
    const n = this.n;
    const meta: WebMeta = { tabs: [{ id: 1, title: 'Example Library', url: 'https://www.library.example/list' }], tab: 1, w: 780, h: 1300, line: 1 };
    this.pcDoc({ sid: c.sid, pub: await publicHalf(this.keys!), ack: this.ack, n, d: await seal(this.key!, c.sid, 'pc', n, new TextEncoder().encode(JSON.stringify(meta))) });
  }
  private place = (): Place => ({ page: 'long', y: this.y, h: 1300, full: LONG * 2, k: this.k });
  private async give(k: 'video' | 'frame' | 'more', head: object, body: Uint8Array) {
    this.n += 1;
    const n = this.n;
    const h = new TextEncoder().encode(JSON.stringify(head));
    const raw = new Uint8Array(2 + h.length + body.length);
    raw.set([h.length >> 8, h.length & 255]); raw.set(h, 2); raw.set(body, 2 + h.length);
    const d = await seal(this.key!, this.client!.sid, k, n, raw);
    const { out } = this;
    setTimeout(() => out?.({ sid: this.client!.sid, n, k, d } as LineDoc), this.delay / 2);
  }
  private paint(g: OffscreenCanvasRenderingContext2D, y: number, h: number, name: string) {
    g.setTransform(2, 0, 0, 2, 0, -y);
    g.fillStyle = '#fff'; g.fillRect(0, y / 2, 390, h / 2);
    for (let i = Math.floor(y / 200); i * 200 < y + h; i += 1) {
      g.fillStyle = `hsl(${i * 37} 45% 70%)`; g.fillRect(16, i * 100 + 12, 76, 76);
      g.fillStyle = '#111'; g.font = '18px sans-serif'; g.fillText(`Item ${i + 1}`, 108, i * 100 + 42);
      g.fillStyle = '#555'; g.font = '14px sans-serif'; g.fillText(`A line about this item, ${name}`, 108, i * 100 + 68);
    }
  }
  private film() {
    if (!this.out) return;
    const at = this.place();
    const shot = `${at.y}|${at.k}`;
    if (shot === this.shot) {
      if (this.stillAt && performance.now() - this.stillAt > 250) { this.stillAt = 0; void this.still(at); }
      return;
    }
    this.shot = shot;
    this.stillAt = performance.now();
    if (!this.asked || this.mute) return;
    if (!this.enc) {
      const heads: { at: Place; a: number }[] = [];
      this.enc = new VideoEncoder({ error: console.error, output: (c) => {
        const d = new Uint8Array(c.byteLength);
        c.copyTo(d);
        void this.give('video', { ...heads.shift()!.at, a: this.ack, key: c.type === 'key' ? 1 : 0, w: 780 }, d);
      } });
      const small = this.asked === 'light' ? 2 / 3 : 1;
      this.enc.configure({ codec: 'vp8', width: 780 * small, height: Math.round((1300 * small) / 2) * 2, bitrate: 6e6, latencyMode: 'realtime' });
      Object.assign(this.enc, { heads });
      this.f = 0;
    }
    (this.enc as unknown as { heads: object[] }).heads.push({ at, a: this.ack });
    this.paint(this.g, at.y, 1300, 'video');
    const frame = new VideoFrame(this.g.canvas, { timestamp: this.f * 22_000 });
    this.enc.encode(frame, { keyFrame: this.f === 0 });
    this.f += 1;
    frame.close();
  }
  private async still(at: Place) {
    for (const [k, y, h] of [['frame', at.y, 1300], ['more', at.y + 1300, Math.min(2600, at.full - at.y - 1300)]] as const) {
      if (h < 1) continue;
      const c = new OffscreenCanvas(780, h);
      this.paint(c.getContext('2d')!, y, h, 'still');
      const b = await c.convertToBlob({ type: 'image/jpeg', quality: 0.9 });
      if (`${this.y}|${this.k}` !== `${at.y}|${at.k}`) return;
      await this.give(k, { ...at, y, h }, new Uint8Array(await b.arrayBuffer()));
    }
  }
}

function VideoPreview() {
  const [state, setState] = useState<WebState>({ phase: 'connecting', meta: null, at: null, pics: [], busy: false });
  const session = useRef<WebSession | null>(null);
  useEffect(() => {
    const pc = new VideoPc();
    const ask = new URLSearchParams(window.location.search);
    pc.delay = Number(ask.get('delay') ?? 80);
    pc.mute = ask.has('old');
    const s = new WebSession(pc.wire, { w: 390, h: 650 }, setState);
    session.current = s;
    Object.assign(window, { webPc: pc, webSession: s });
    void s.start();
    return () => s.stop();
  }, []);
  return <WebView state={state} send={(ev) => session.current?.send(ev)} onSize={() => {}} onRetry={() => {}} msgs={MSGS} onSay={() => {}} chatOpen={false} onChat={() => {}} mouse={new URLSearchParams(window.location.search).has('mouse')} />;
}
const MSGS: ChatMsg[] = [
  { id: '1', by: 'you', text: 'Renew the two books due on Friday', ts: '2026-11-05T09:00:00Z', status: 'done' },
  { id: '2', by: 'nexo', text: 'The site asks for your password first. Type it in the page and press Continue.', ts: '2026-11-05T09:01:00Z' },
];

/** A puzzle in a frame over the page, as a sign-in shows it. A finger on it works the puzzle. */
const PUZZLE = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="780" height="1300" viewBox="0 0 390 650" font-family="sans-serif"><rect width="390" height="650" fill="#777"/><rect x="35" y="125" width="320" height="400" rx="8" fill="#fff"/><rect x="45" y="135" width="300" height="80" fill="#00838f"/><text x="57" y="170" fill="#fff" font-size="16">Drag the shape to its shadow</text><rect x="45" y="230" width="300" height="200" fill="#cfd8dc"/><rect x="60" y="250" width="50" height="50" fill="#e65100"/><rect x="260" y="350" width="50" height="50" fill="#90a4ae"/><rect x="275" y="470" width="65" height="34" rx="4" fill="#555"/><text x="291" y="492" fill="#fff" font-size="14">Skip</text></svg>')}`;

/** What the tab would have sent, for a script to look at. */
const WIDE = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1300" height="760"><rect width="1300" height="760" fill="#fff"/><rect width="1300" height="64" fill="#234"/><g font-family="sans-serif" fill="#fff" font-size="20"><text x="60" y="40">Example Library</text><text x="1010" y="40">Books   Loans   Help</text></g><g font-family="sans-serif" fill="#222"><text x="60" y="130" font-size="26">Sign in</text><rect x="60" y="160" width="420" height="44" fill="#fff" stroke="#888"/><text x="60" y="270" font-size="16">Opening hours, new arrivals and your loans are on this page.</text></g></svg>')}`;
const mark = (c: string, t: string) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="${c}"/><text x="16" y="23" font-size="19" font-family="sans-serif" text-anchor="middle" fill="#fff">${t}</text></svg>`)}`;
const PINS = ([['Library', 'library', '', true], ['Courses', 'courses', mark('#1b4b7a', 'C'), false], ['Mail', 'mail', mark('#c5221f', 'M'), true], ['Search', 'search', '', false], ['Shop', 'shop', mark('#e07b00', 'S'), false], ['生協', 'coop', '', false], ['Post office', 'post', mark('#b8000b', 'P'), false], ['City water office', 'water', '', false]] as const).map(([name, h, icon, on]) => ({ name, url: `https://${h}.example/`, icon, in: on }));
const sentEvents: WebEvent[] = [];
(window as unknown as { webSent: WebEvent[] }).webSent = sentEvents;

export function WebPreview({ which }: { which: string }) {
  const [chat, setChat] = useState(which === 'web-chat');
  const base: WebMeta = { tabs: [{ id: 1, title: 'Example Library', url: 'https://www.library.example/login' }, { id: 2, title: 'Timetable', url: 'https://bus.example/' }], tab: 1, w: 390, h: 650 };
  const password = { kind: 'text' as const, label: 'Password', id: '1 pw', x: 16, y: 460, top: 460, w: 358, h: 44, secret: true };
  const card = { kind: 'text' as const, label: 'Card number', id: '0 card', x: 16, y: 160, top: 160, w: 358, h: 44, filled: true, next: true };
  const ask = { id: 'a', kind: 'input' as const, text: 'Sign in to the library, so your books can be renewed.' };
  const sites = [{ site: 'google.com', since: '2026-11-01', until: '2027-12-01' }, { site: 'library.example', since: '2026-11-05', until: 'restart' }];
  const meta: WebMeta = which === 'web-type' ? { ...base, field: password }
    : which === 'web-start' ? { ...base, tabs: [{ id: 1, title: '', url: '' }], start: { pins: PINS, recent: [{ name: 'Opening hours in the holidays, Example Museum', url: 'https://museum.example/hours', icon: '', in: false }, { name: 'Bus times', url: 'https://bus.example/', icon: PINS[1]!.icon, in: false }] } }
    : which === 'web-wants' ? { ...base, wants: { id: 'w', many: false, accept: '.pdf' } }
    : which === 'web-file' ? { ...base, file: { id: 'f', name: 'timetable-2027.pdf', size: 1_240_000 } }
    : which === 'web-pc' ? { ...base, w: 1300, h: 760, desktop: true, field: { ...card, x: 60, y: 160, top: 160, w: 420, next: false } }
    : which === 'web-puzzle' ? { ...base, own: [[35, 125, 320, 400, 3]] }
    : which === 'web-next' ? { ...base, field: card }
    : which === 'web-ready' ? { ...base, ask: { ...ask, ready: true, text: 'The library sends a code that lasts ten minutes. It goes out when you say you are here.' } }
    : which === 'web-going' ? { ...base, ask: { ...ask, going: true } }
    : which === 'web-away' ? { ...base, tab: 2, ask: { ...ask, tab: 1 } }
    : which === 'web-ask' ? { ...base, field: password, ask }
      : which === 'web-allow' ? { ...base, ask: { id: 'a', kind: 'allow', text: 'Nexo wants to press "Renew" on library.example.' } }
        : which === 'web-select' ? { ...base, field: { kind: 'select', label: 'Branch', y: 160, h: 44, index: 1, options: ['North', 'Central', 'South'] } }
          : which === 'web-box' ? { ...base, dialog: { type: 'confirm', text: 'Leave without saving?' } }
            : { ...base, sites, ...(which === 'web-notice' ? { notice: 'There is no page before this one.' } : {}) };
  const state: WebState = which === 'web-silent' ? { phase: 'silent', meta: null, at: null, pics: [], busy: false } : { phase: 'live', meta, at: { page: 'a', y: 0, h: 650, full: 650 }, pics: [{ url: PAGE, page: 'a', y: 0, h: 650 }], busy: false };
  if (which === 'web-pc') state.pics = [{ url: WIDE, page: 'a', y: 0, h: 760 }];
  if (which === 'web-pc') state.at = { page: 'a', y: 0, h: 760, full: 760 };
  if (which === 'web-puzzle') state.pics = [{ url: PUZZLE, page: 'a', y: 0, h: 650 }];
  if (which === 'web-video') return <VideoPreview />;
  if (which === 'web-scroll') return <ScrollPreview base={base} />;
  return <WebView state={state} send={(ev) => { sentEvents.push(ev); }} onSize={() => {}} onRetry={() => {}} msgs={MSGS} onSay={() => {}} chatOpen={chat} onChat={setChat} mouse={which === 'web-pc'}
    onFiles={async (id, files) => { sentEvents.push({ t: 'files', id, files: files.map((f) => ({ name: f.name, type: f.type, parts: [f.size] })) }); }}
    onTake={async () => new Blob(['hello'])} />;
}
