import { takePending } from './openinweb';
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type PointerEvent } from 'react';
import { Bytes, doc, getDoc, onSnapshot, setDoc } from 'firebase/firestore';
import { sendChat, watchChat } from './cards';
import { chatNote, chatPartial, chatState, nearEnd, outgoing, type ChatMsg } from './chatlogic';
import { offText, Writing } from './Writing';
import { useChangedAt, useClock } from './useAlive';
import { onEnterSend } from './enterkey';
import { db } from './firebase';
import { Linkified } from './Linkified';
import { usePersisted } from './persist';
import { WebStart } from './WebStart';
import { SendFile, TakeFile } from './WebFiles';
import { keyMove, Typed } from './webkeys';
import { KeepLogin, Suggest, Under, type Typed as TypedLogin } from './WebExtras';
import { canKeep, pick } from './webkept';
import { onAndroid, phoneBrowser } from './phoneweb';
import { ConfirmButton } from './ConfirmButton';
import { fit, FULL, hostOf, ownAt, overField, ringAt, pan, Scroller, showField, thin, toPage, WebSession, zoomAt, type Box, type Pic, type View, type SignedSite, type WebEvent, type WebField, type WebMeta, type WebState, type Wire } from './websession';
import { Line } from './webdirect';
import { Sheet } from './webvideo';
import './web.css';

const Icon = ({ d, size = 22 }: { d: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);

interface ViewProps {
  state: WebState;
  send: (ev: WebEvent) => void;
  onSize: (w: number, h: number) => void;
  onRetry: () => void;
  msgs: ChatMsg[];
  onSay: (text: string) => void;
  chatOpen: boolean;
  onChat: (open: boolean) => void;
  /** He is at a computer: the keyboard and the mouse go straight to the page. */
  mouse?: boolean;
  onFiles?: (id: string, files: File[]) => Promise<void>;
  onTake?: (id: string) => Promise<Blob>;
}
const NO = () => Promise.reject(new Error('not here'));

/** The tab itself: everything it knows comes in through props, so it renders the same in the preview. */
export function WebView({ state, send, onSize, onRetry, msgs, onSay, chatOpen, onChat, mouse = false, onFiles = NO, onTake = NO }: ViewProps) {
  const { meta, phase } = state;
  const [tabsOpen, setTabsOpen] = useState(false);
  // An answered question goes at once, so a second press cannot land on the next one by mistake.
  const [answered, setAnswered] = useState('');
  const flush = useRef<(end: End) => void>(() => {});
  const tab = meta?.tabs.find((t) => t.id === meta.tab);
  const live = phase === 'live' && !meta?.starting;
  const field = meta?.field;
  const ask = meta?.ask && meta.ask.id !== answered ? meta.ask : null;
  // What he copied on the page goes to the clipboard of the device he is at.
  const copied = meta?.copied;
  const [toCopy, setToCopy] = useState('');
  const sendRef = useRef(send);
  sendRef.current = send;
  useEffect(() => {
    if (!copied) return;
    navigator.clipboard.writeText(copied.text).then(() => setToCopy(''), () => setToCopy(copied.text)).finally(() => sendRef.current({ t: 'copied' }));
  }, [copied?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const over = !mouse && field?.kind === 'text' && live && !(field.multiline && field.filled) && !meta?.dialog;
  const login = useRef<TypedLogin | null>(null);        // what he typed to sign in, until the page lets him in and he says whether to keep it
  const lastUser = useRef('');
  const [cleared, setCleared] = useState(0);
  const typedSecret = (f: WebField, password: string) => { if (f.login && password) login.current = { site: f.login.site, user: f.login.user || lastUser.current, password, at: Date.now() }; };
  const answer = (ok: boolean) => { if (ask) { setAnswered(ask.id); send({ t: 'answer', id: ask.id, ok }); } };
  return (
    <main className="web" data-line={state.direct ? 1 : undefined} data-video={state.video ? 1 : undefined} data-chat={chatOpen || undefined}>
      <AddressBar back={!meta?.line || !!meta.back} places={meta?.places} url={tab?.url ?? ''} count={meta?.tabs.length ?? 0} send={send} live={live} tabsOpen={tabsOpen} onTabs={() => setTabsOpen(!tabsOpen)} chatOpen={chatOpen} onChat={() => onChat(!chatOpen)} />
      <div className={`web-progress ${phase === 'connecting' || meta?.starting || meta?.loading || (state.busy && !state.direct) ? 'on' : ''}`} aria-hidden="true" />
      {ask ? (
        <section className="web-ask" role="alertdialog" aria-label="Nexo needs you">
          <p><strong>{ask.kind === 'allow' ? 'Allow this?' : ask.going ? 'You look signed in.' : ask.ready ? 'Ready when you are.' : 'Nexo needs you'}</strong> {ask.going ? 'Nexo goes on in a moment.' : ask.text}</p>
          {ask.steps && !ask.going ? <p className="web-steps">Step {ask.step} of {ask.steps}<i aria-hidden="true">{Array.from({ length: ask.steps }, (_, i) => <b key={i} data-on={i < (ask.step ?? 1) || undefined} />)}</i></p> : null}
          <div className="web-row">
            {ask.tab ? <button type="button" className="chip-btn web-start" onClick={() => send({ t: 'tab', id: ask.tab! })}>Show the page</button> : null}
            {ask.going ? <button type="button" className="chip-btn" onClick={() => send({ t: 'notyet', id: ask.id })}>Not yet</button>
              : <button type="button" className="chip-btn" onClick={() => answer(false)}>{ask.kind === 'allow' ? 'No' : 'Stop'}</button>}
            {ask.step && ask.step > 1 && !ask.going ? <button type="button" className="chip-btn" onClick={() => send({ t: 'step', id: ask.id, to: ask.step! - 1 })}>Back</button> : null}
            {ask.step && ask.step < (ask.steps ?? 0) && !ask.going ? <button type="button" className="chip-btn primary" onClick={() => send({ t: 'step', id: ask.id, to: ask.step! + 1 })}>Next</button> : <button type="button" className="chip-btn primary" onClick={() => answer(true)}>{ask.kind === 'allow' ? 'Allow' : ask.going ? 'Go on now' : ask.ready ? 'I am here' : 'Continue'}</button>}
          </div>
        </section>
      ) : null}
      {meta?.entered && live ? <KeepLogin key={meta.entered.id} entered={meta.entered} typed={login} send={send} /> : null}
      {meta?.notice ? <p className="web-notice" role="status">{meta.notice}</p> : null}
      <div className="web-mid">
      <Stage state={state} send={send} onSize={onSize} blank={live && !tab?.url} holdSize={chatOpen} typing={over ? `${tab?.id}|${tab?.url}|${field?.id ?? field?.label}|${cleared}` : null} onSecret={typedSecret} onWord={(w) => { lastUser.current = w; }} direct={!!state.direct} flush={flush} mouse={mouse && live} />
      {live && meta?.start ? <WebStart start={meta.start} send={send} /> : null}
      </div>
      {toCopy ? <p className="web-notice web-row"><span>The text is ready.</span><button type="button" className="chip-btn small web-end" onClick={() => { void navigator.clipboard.writeText(toCopy).then(() => setToCopy('')); }}>Copy it</button></p> : null}
      {phase === 'silent' || phase === 'elsewhere' || phase === 'failed' ? (
        <div className="web-cover" role="status">
          <p>{phase === 'elsewhere' ? 'The browser is open on another device.' : phase === 'silent' ? 'The PC is not answering. It has to be on.' : 'This phone cannot open a protected session.'}</p>
          {phase === 'failed' ? null : <button type="button" className="chip-btn primary" onClick={onRetry}>{phase === 'elsewhere' ? 'Use it here' : 'Try again'}</button>}
        </div>
      ) : null}
      {tabsOpen && meta ? <Tabs meta={meta} send={send} onClose={() => setTabsOpen(false)} /> : null}
      {meta?.dialog ? <PageBox key={meta.dialog.text} dialog={meta.dialog} send={send} />
        : meta?.wants ? <SendFile key={meta.wants.id} wants={meta.wants} onSend={(files) => onFiles(meta.wants!.id, files)} onCancel={() => send({ t: 'nofile' })} />
        : meta?.file ? <TakeFile key={meta.file.id} file={meta.file} onTake={() => onTake(meta.file!.id)} onDrop={() => send({ t: 'gotfile', id: meta.file!.id })} />
        : meta?.under ? <Under key={meta.under.id} under={meta.under} send={send} />
        : field?.kind === 'select' ? <Options field={field} send={send} />
          : over && field ? <FieldBar field={field} send={(ev) => { if (ev.t === 'login') login.current = null; send(ev); }} flush={flush} onClear={() => setCleared((n) => n + 1)} />
          : field?.kind === 'text' && live && !mouse ? <TypeBar key={`${tab?.id}|${tab?.url}|${field.label}|${Math.round(field.y)}`} field={field} send={send} /> : null}
      {chatOpen ? <ChatPanel msgs={msgs} onSay={onSay} /> : null}
    </main>
  );
}

function AddressBar({ back, places, url, count, send, live, tabsOpen, onTabs, chatOpen, onChat }: { back: boolean; places: WebMeta['places']; url: string; count: number; send: ViewProps['send']; live: boolean; tabsOpen: boolean; onTabs: () => void; chatOpen: boolean; onChat: () => void }) {
  const [text, setText] = useState<string | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  const fresh = useRef(false);      // the first press marks the whole address, the next ones place the cursor
  const go = (e: FormEvent) => {
    e.preventDefault();
    const t = (text ?? '').trim();
    if (t && t !== url) send({ t: 'open', url: t });
    ref.current?.blur();
  };
  const pickOne = (u: string) => { send({ t: 'open', url: u }); ref.current?.blur(); };
  return (
    <form className="web-bar" onSubmit={go}>
      <button type="button" className="icon-btn" aria-label="Back" disabled={!live || !back} onClick={() => send({ t: 'back' })}><Icon d="m15 5-7 7 7 7" /></button>
      <button type="button" className="icon-btn" aria-label="Reload" disabled={!live} onClick={() => send({ t: 'reload' })}><Icon d="M20 11a8 8 0 1 0-2.300 6M20 5v6h-6" size={20} /></button>
      <label className="sr" htmlFor="web-url">Address or search</label>
      <input id="web-url" ref={ref} className="reply-input web-url" inputMode="url" enterKeyHint="go" autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} disabled={!live}
        placeholder="Address or search" value={text ?? hostOf(url)} onFocus={() => { setText(url); send({ t: 'places', on: true }); fresh.current = true; }}
        onClick={(e) => { if (fresh.current) e.currentTarget.select(); fresh.current = false; }} onBlur={() => { setText(null); send({ t: 'places', on: false }); }} onChange={(e) => setText(e.target.value)} />
      <button type="button" className="icon-btn" aria-label={`Tabs, ${count} open`} aria-expanded={tabsOpen} disabled={!live} onClick={onTabs}><span className="web-count">{count}</span></button>
      <button type="button" className="icon-btn" aria-label={chatOpen ? 'Close the chat' : 'Live chat'} aria-pressed={chatOpen} onClick={onChat}><Icon d="M4 5h16v11H9l-5 4z" /></button>
      {text !== null && places ? <Suggest places={places} text={text === url ? '' : text} onPick={pickOne} /> : null}
    </form>
  );
}

type End = '' | 'enter' | 'next';

function Stage({ direct, onSecret, onWord, state, send, onSize, blank, holdSize, typing, flush, mouse }: { direct: boolean; onSecret: (f: WebField, text: string) => void; onWord: (text: string) => void; mouse: boolean; typing: string | null; flush: { current: (end: End) => void }; state: WebState; send: ViewProps['send']; onSize: ViewProps['onSize']; blank: boolean; holdSize: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setView] = useState<View>(FULL);
  const scroller = useRef<Scroller>(null as unknown as Scroller);
  scroller.current ??= new Scroller();
  const [spotY, setSpotY] = useState({ shown: 0, pull: 0 });
  const loop = useRef({ id: 0, at: 0 });
  const [dot, setDot] = useState<{ x: number; y: number; k: number } | null>(null);
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const drag = useRef({ moved: false, caught: false, at: 0, speed: 0, pinch: 0, cx: 0, cy: 0, x: 0, y: 0 });
  const wheel = useRef(0);
  // A finger on a part of the page that moves by itself (a list, a map, a slider) goes to the page as it moves.
  const own = useRef({ how: 0, on: false, at: 0, x: 0, y: 0, x0: 0, y0: 0, t: 0 });
  // Without the direct line a drag goes whole when the finger lifts, so a puzzle can still be moved. Null while there is a line.
  const path = useRef<[number, number, number][] | null>(null);
  const pathAt = useRef(0);
  const [drawn, setDrawn] = useState<{ x: number; y: number } | null>(null);
  const press1 = useRef(0);
  useEffect(() => () => { window.clearTimeout(press1.current); window.clearTimeout(own.current.t); }, []);
  const [pulled, setPulled] = useState(false);
  const { meta, at: place, pics, video } = state;
  const box: Box = { stageW: size.w || 1, stageH: size.h || 1, pageW: meta?.w ?? (size.w || 1), pageH: meta?.h ?? (size.h || 1) };

  // The canvas the video is drawn on, one more piece of the page over the still ones.
  const sheet = useRef<Sheet | null>(null);
  const canvas = useRef((el: HTMLCanvasElement | null) => { sheet.current = el && new Sheet(el); }).current;
  const seen = useRef<Pic[]>([]);
  const now = useRef({ video, pics });
  now.current = { video, pics };
  const pieces = () => [...now.current.pics, ...(sheet.current?.piece ?? [])];
  /** Draw the newest frame, if there is one, and take the place it was made at. */
  const film = () => {
    const next = sheet.current && now.current.video?.take();
    if (!next) return;
    sheet.current!.draw(next.frame, next.head);
    next.frame.close();
    scroller.current.place(next.head, pieces(), performance.now());
  };
  /** The next place for the PC, while it follows live. */
  const tell = () => { const go = scroller.current.tell(performance.now()); if (go) out.current({ t: 'to', ...go }); };

  // The page is laid out for the window at rest. The keyboard and the chat only cover part of it, so the page does not jump.
  const hold = useRef(holdSize);
  hold.current = holdSize;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const measure = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      setSize({ w, h });
      const typing = document.activeElement instanceof HTMLElement && document.activeElement.matches('input, textarea');
      if (!hold.current && !typing && !document.querySelector('.web-type') && w > 0 && h > 0) onSize(w, h);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const draw = () => { const { shown, pull } = scroller.current; setSpotY((v) => (v.shown === shown && v.pull === pull ? v : { shown, pull })); };
  const run = () => {
    if (loop.current.id) return;
    loop.current.at = performance.now();
    const step = (now: number) => {
      film();
      const on = scroller.current.step(Math.min(64, Math.max(0, now - loop.current.at)), performance.now());
      loop.current.at = now;
      draw();
      tell();
      loop.current.id = on || scroller.current.untold ? requestAnimationFrame(step) : 0;
    };
    loop.current.id = requestAnimationFrame(step);
  };
  useEffect(() => () => { cancelAnimationFrame(loop.current.id); loop.current.id = 0; }, []);
  // Before the picture is painted, so a new one never shows for a moment in the place of the old one.
  useLayoutEffect(() => {
    if (place && sheet.current?.page && sheet.current.page !== place.page && !video?.waiting) sheet.current.empty();
    if (place) scroller.current.place(place, pieces(), performance.now()); else scroller.current.reset();
    draw();
    run();
  }, [place]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    // A still picture newer than the video is clearer, so the video opens for it in the same paint that shows it.
    pics.forEach((p) => { if (!p.under && !seen.current.includes(p)) sheet.current?.open(p.page, p.y, p.h); });
    seen.current = pics;
    scroller.current.more(pieces());
    run();
  }, [pics]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => { sheet.current?.scale(box.stageW / box.pageW); }, [box.stageW, box.pageW, blank, !place]);
  useLayoutEffect(() => {
    scroller.current.follows(!!video);
    if (video) video.wake = run;
    run();
    return () => { if (video) video.wake = undefined; };
  }, [video, blank]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Tell the PC how far the page went. */
  const settle = (speed: number, p: { x: number; y: number }) => {
    if (scroller.current.pulled && !view.y) send({ t: 'reload' });
    setPulled(false);
    const go = scroller.current.release(speed, performance.now());
    const from = toPage(view, Math.min(Math.max(p.x, 1), box.stageW - 1), Math.min(Math.max(p.y, 1), box.stageH - 1), box);
    if (go && from) send({ t: 'scroll', ...from, ...go });
    run();
  };

  const field = meta?.field;
  useEffect(() => { setView((v) => (field ? showField(v, field, box) : fit(v, box))); }, [field?.y, field?.label, size.h, size.w, box.pageH]); // eslint-disable-line react-hooks/exhaustive-deps
  const at = meta?.tabs.find((t) => t.id === meta.tab)?.url;
  useEffect(() => { setView(FULL); }, [at, meta?.tab]);

  // At a computer: letters, keys and the mouse go to the page as they are.
  const keys = useRef<HTMLTextAreaElement>(null);
  const out = useRef(send);
  out.current = send;
  const typed = useRef<Typed>(null as unknown as Typed);
  typed.current ??= new Typed((ev) => out.current(ev));
  const [composing, setComposing] = useState(false);
  const click = useRef({ x: 0, y: 0, at: 0, n: 0 });
  const rest = useRef({ t: 0, x: -99, y: -99 });
  useEffect(() => () => window.clearTimeout(rest.current.t), []);
  const point = (e: PointerEvent) => { const p = spot(e); return toPage(view, p.x, p.y, box); };
  const hover = (e: PointerEvent) => {
    const at = point(e);
    window.clearTimeout(rest.current.t);
    // A menu opens where the mouse rests; the way there is not sent.
    if (at && Math.hypot(at.x - rest.current.x, at.y - rest.current.y) > 12) rest.current.t = window.setTimeout(() => { rest.current = { t: 0, ...at }; out.current({ t: 'hover', ...at }); }, 200);
  };
  const press = (e: PointerEvent, right: boolean) => {
    const at = point(e);
    if (!at) return;
    const p = spot(e);
    const c = click.current;
    const n = !right && e.timeStamp - c.at < 450 && Math.hypot(p.x - c.x, p.y - c.y) < 6 ? Math.min(3, c.n + 1) : 1;
    click.current = { ...p, at: e.timeStamp, n };
    window.clearTimeout(rest.current.t);
    rest.current = { t: 0, ...at };
    typed.current.flush();
    setDot({ ...p, k: e.timeStamp });
    send({ t: 'click', ...at, ...(n > 1 ? { n } : {}), ...(right ? { right } : {}) });
  };
  // Japanese being composed shows over its field, or at the edge nearest to it when that is out of view.
  const keysAt = ((): { left: number; top: number; width: number } => {
    if (field?.kind !== 'text') return { left: 8, top: 8, width: 240 };
    const f = overField(view, place?.page ? field : { ...field, top: field.y }, place?.page ? spotY.shown + spotY.pull : 0, box);
    return { left: Math.max(0, f.left), width: Math.max(120, f.width), top: Math.min(Math.max(4, f.top), Math.max(4, box.stageH - 48)) };
  })();
  const held = useRef<{ x: number; y: number; px: number; py: number } | null>(null);

  const spot = (e: { clientX: number; clientY: number }) => { const r = ref.current!.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  /** Over a list inside the page, only `scroll` reaches what is under the finger or the mouse. */
  const inner = (p: { x: number; y: number }) => { const on = toPage(view, p.x, p.y, box); return !!on && (ownAt(meta?.own, on.x, on.y) & 2) > 0; };
  const apart = () => { const [a, b] = [...fingers.current.values()]; return a && b ? { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : null; };
  const down = (e: PointerEvent) => {
    if (mouse && e.pointerType === 'mouse') {
      e.preventDefault();
      window.clearTimeout(rest.current.t);
      keys.current?.focus({ preventScroll: true });
      e.currentTarget.setPointerCapture(e.pointerId);
      const at = point(e);
      held.current = at && e.button === 0 ? { ...at, px: e.clientX, py: e.clientY } : null;
      if (e.button === 2) press(e, true);
      return;
    }
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = spot(e);
    fingers.current.set(e.pointerId, p);
    // A finger on a gliding page stops it, and does not press what happens to be under it.
    const caught = scroller.current.gliding || drag.current.caught && fingers.current.size > 1;
    if (fingers.current.size === 1) scroller.current.hold(inner(p));
    const two = apart();
    drag.current = { moved: fingers.current.size > 1, caught, at: e.timeStamp, speed: 0, pinch: two?.d ?? 0, cx: two?.x ?? 0, cy: two?.y ?? 0, ...p };
    window.clearTimeout(press1.current);
    const on = toPage(view, p.x, p.y, box);
    const one = fingers.current.size === 1 && !caught && on;
    if (own.current.on) finger('cancel', own.current);
    // Zoomed in, or without the direct line, only what a finger works itself (a map, a puzzle) gets it; a list is scrolled as the page is.
    const how = one ? ownAt(meta?.own, on.x, on.y) : 0;
    own.current = { ...own.current, how: how === 3 || (direct && view.z === 1) ? how : 0, on: false, x: on?.x ?? 0, y: on?.y ?? 0, x0: on?.x ?? 0, y0: on?.y ?? 0 };
    if (one) press1.current = window.setTimeout(() => { drag.current.moved = drag.current.caught = true; navigator.vibrate?.(12); send({ t: 'hold', ...on }); }, 520);
  };
  const finger = (what: 'start' | 'move' | 'end' | 'cancel', at: { x: number; y: number }) => {
    own.current.on = what === 'start' || what === 'move';
    own.current.at = performance.now();
    if (what === 'start') { path.current = direct ? null : []; pathAt.current = own.current.at; }
    const whole = path.current;
    if (!whole) { send({ t: 'touch', p: what, x: at.x, y: at.y }); return; }
    if (what === 'start' || what === 'move') whole.push([at.x, at.y, Math.round(own.current.at - pathAt.current)]);
    else { path.current = null; setDrawn(null); if (what === 'end') send({ t: 'path', pts: thin(whole) }); }
  };
  /** The page hears of the finger at most 40 times a second, and always of the last place. */
  const trail = () => {
    const o = own.current;
    window.clearTimeout(o.t);
    const wait = 25 - (performance.now() - o.at);
    if (wait <= 0) finger('move', o); else o.t = window.setTimeout(() => { if (own.current.on) finger('move', own.current); }, wait);
  };
  const move = (e: PointerEvent) => {
    if (mouse && e.pointerType === 'mouse') { if (e.buttons === 0) hover(e); return; }
    const was = fingers.current.get(e.pointerId);
    if (!was) return;
    const now = spot(e);
    const d = drag.current;
    fingers.current.set(e.pointerId, now);
    const two = apart();
    if (two) {
      if (d.pinch > 0) { const k = two.d / d.pinch; const [mx, my] = [d.cx - two.x, d.cy - two.y]; setView((v) => pan(zoomAt(v, v.z * k, two.x, two.y, box), mx, my, box).view); }
      Object.assign(d, { pinch: two.d, cx: two.x, cy: two.y });
      return;
    }
    if (!d.moved && Math.hypot(now.x - d.x, now.y - d.y) < 10) { fingers.current.set(e.pointerId, was); return; }
    window.clearTimeout(press1.current);
    const o = own.current;
    if (!d.moved && o.how & (Math.abs(now.x - d.x) > Math.abs(now.y - d.y) ? 1 : 2)) { finger('start', { x: o.x0, y: o.y0 }); }
    d.moved = true;
    if (o.on) {
      const s = (box.stageW / box.pageW) * view.z;
      Object.assign(o, { x: Math.round(o.x0 + (now.x - d.x) / s), y: Math.round(o.y0 + (now.y - d.y) / s) });
      trail();
      if (path.current) setDrawn(now);
      return;
    }
    const dy = was.y - now.y;
    d.speed = 0.7 * d.speed + 0.3 * (dy / Math.max(1, e.timeStamp - d.at));
    d.at = e.timeStamp;
    const r = pan(view, was.x - now.x, dy, box);
    setView(r.view);
    scroller.current.move(r.rest);
    setPulled(scroller.current.pulled && !r.view.y);
    draw();
    tell();
    run();
  };
  const up = (e: PointerEvent) => {
    if (mouse && e.pointerType === 'mouse') {
      const from = held.current;
      held.current = null;
      if (!from) return;
      const to = point(e);
      if (Math.hypot(e.clientX - from.px, e.clientY - from.py) < 5) press(e, false);
      else if (to) { typed.current.flush(); send({ t: 'drag', x: from.x, y: from.y, x2: to.x, y2: to.y }); }
      return;
    }
    if (!fingers.current.delete(e.pointerId) || fingers.current.size > 0) return;
    window.clearTimeout(press1.current);
    if (own.current.on) {
      window.clearTimeout(own.current.t);
      finger('move', own.current);
      finger('end', own.current);
      settle(0, drag.current);
      return;
    }
    const d = drag.current;
    const p = spot(e);
    const on = toPage(view, p.x, p.y, box);
    settle(d.moved && e.timeStamp - d.at < 80 ? d.speed : 0, d);
    if (!d.moved && !d.caught && on) {
      setDot({ ...p, k: e.timeStamp });
      send({ t: 'tap', ...on });
    }
  };
  const cancel = (e: PointerEvent) => { window.clearTimeout(press1.current); if (own.current.on) finger('cancel', own.current); if (fingers.current.delete(e.pointerId) && fingers.current.size === 0) settle(0, drag.current); };
  const px = (box.stageW / box.pageW) * view.z;

  return (
    <div className="web-stage" ref={ref} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel} onContextMenu={(e) => { if (mouse) e.preventDefault(); }}
      onWheel={(e) => {
        const p = spot(e);
        if (!wheel.current) scroller.current.hold(inner(p));
        scroller.current.move(e.deltaY);
        draw();
        tell();
        run();
        window.clearTimeout(wheel.current);
        wheel.current = window.setTimeout(() => { wheel.current = 0; settle(0, p); }, 120);
      }}>
      {blank ? <p className="web-blank">Type an address or a search above.</p>
        : place ? (
          <div className="web-paper" role="img" aria-label={`The page ${hostOf(at ?? '')}`} style={{ transform: `translate(${-view.x}px, ${-view.y - (spotY.shown + spotY.pull) * px}px) scale(${view.z})` }}>
            {pics.map((p) => <img key={p.url} src={p.url} alt="" draggable={false} decoding="sync" style={{ top: p.y * (box.stageW / box.pageW) }} />)}
            <canvas ref={canvas} aria-hidden="true" />
          </div>
        )
          : <p className="web-blank">Opening the browser on the PC</p>}
      {mouse ? (
        <textarea ref={keys} className="web-keys" data-composing={composing || undefined} aria-label="The page. Keys go to it. F6 leaves it." autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
          style={keysAt}
          onCompositionStart={() => setComposing(true)}
          onCompositionEnd={(e) => { setComposing(false); typed.current.add(e.data); e.currentTarget.value = ''; }}
          onInput={(e) => { if ((e.nativeEvent as InputEvent).isComposing) return; if (e.currentTarget.value) typed.current.add(e.currentTarget.value); e.currentTarget.value = ''; }}
          onPaste={(e) => { const t = e.clipboardData.getData('text'); e.preventDefault(); if (t) { typed.current.flush(); send({ t: 'type', text: t }); } }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            const m = keyMove(e);
            if (!m) return;
            e.preventDefault();
            if (m === 'leave') { document.getElementById('web-url')?.focus(); return; }
            m.send.forEach((ev) => typed.current.press(ev));
          }} />
      ) : null}
      {pulled ? <p className="web-pull" role="status">Release to reload</p> : null}
      {meta?.ask?.spot && !meta.ask.going && !meta.dialog && !(typing && field && Math.abs((field.top ?? field.y) - meta.ask.spot[1]) < 4 && Math.abs((field.x ?? 0) - meta.ask.spot[0]) < 4) ? <i className="web-ring" aria-hidden="true" style={ringAt(view, meta.ask.spot, place?.page ? spotY.shown + spotY.pull : 0, box)} /> : null}
      {typing && field ? <FieldBox id={typing} direct={direct} onSecret={onSecret} onWord={onWord} field={field} send={send} flush={flush} style={overField(view, place?.page ? field : { ...field, top: field.y }, place?.page ? spotY.shown + spotY.pull : 0, box)} /> : null}
      {drawn ? <i className="web-held" aria-hidden="true" style={{ left: drawn.x, top: drawn.y }} /> : null}
      {dot ? <i key={dot.k} className="web-dot" style={{ left: dot.x, top: dot.y }} /> : null}
    </div>
  );
}

/**
 * The box he types in, laid over the field in the picture. The words are his phone's until he goes on (Enter, the next field, a tap
 * elsewhere), so they show at once; then they replace what the field held. Nothing is kept, and a hidden field is hidden here too.
 */
function FieldBox({ id, direct, onSecret, onWord, field, send, flush, style }: { id: string; direct: boolean; onSecret: (f: WebField, text: string) => void; onWord: (text: string) => void; field: WebField; send: ViewProps['send']; flush: { current: (end: End) => void }; style: { left: number; top: number; width: number; height: number } }) {
  const [text, setText] = useState('');
  const [was, setWas] = useState(id);
  const sent = useRef('');
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  if (was !== id) { setWas(id); setText(''); }
  useEffect(() => { sent.current = ''; ref.current?.focus({ preventScroll: true }); }, [id]);
  flush.current = (end) => {
    if (text && text !== sent.current) {
      // Only what is new, so a page that suggests while he types sees him typing and not a field that is filled again and again.
      const grows = sent.current !== '' && text.startsWith(sent.current);
      send({ t: 'type', text: grows ? text.slice(sent.current.length) : text, ...(grows ? {} : { replace: true }), ...(end ? { [end]: true } : {}) });
      sent.current = text;
      if (field.secret) onSecret(field, text); else onWord(text);
    }
    else if (end === 'next') send({ t: 'next' });
    else if (end) send({ t: 'key', k: 'Enter' });
  };
  // Over the direct line the page sees the letters as he types them, so its suggestions come. A hidden field waits until he is done.
  const live = direct && !field.secret && !field.multiline;
  const composing = useRef(false);
  useEffect(() => {
    if (!live || !text || composing.current) return undefined;
    const t = window.setTimeout(() => flush.current(''), 90);
    return () => window.clearTimeout(t);
  }, [text, live]); // eslint-disable-line react-hooks/exhaustive-deps
  const change = (v: string) => {
    if (!v && sent.current) { sent.current = ''; send({ t: 'type', text: '', replace: true }); }
    setText(v);
  };
  const common = {
    id: 'web-field', ref, className: 'web-field', style, value: text, 'aria-label': field.label || 'Field on the page', autoCorrect: 'off', autoCapitalize: 'off', spellCheck: false,
    onCompositionStart: () => { composing.current = true; }, onCompositionEnd: () => { composing.current = false; if (live) window.setTimeout(() => flush.current(''), 0); },
    // The keyboard may offer a code sent to the phone, and his own name, mail or address where the page asks for them.
    autoComplete: field.auto ?? (field.mode === 'numeric' ? 'one-time-code' : 'off'), placeholder: field.filled ? 'Filled. Type to replace' : '',
    onChange: (e: { target: { value: string } }) => change(e.target.value), onBlur: () => { if (text) flush.current(''); },
    onPointerDown: (e: PointerEvent) => e.stopPropagation(), onPointerUp: (e: PointerEvent) => e.stopPropagation(),
  };
  if (field.multiline && !field.secret) return <textarea {...common} />;
  return (
    <input {...common} type={field.secret ? 'password' : 'text'} inputMode={field.mode ?? 'text'} enterKeyHint={field.next ? 'next' : 'go'}
      onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); flush.current(field.next ? 'next' : 'enter'); } }} />
  );
}

/** Under the page while a field is open: what the keyboard's own keys may not offer. */
function FieldBar({ field, send, flush, onClear }: { onClear: () => void; field: WebField; send: ViewProps['send']; flush: { current: (end: End) => void } }) {
  const stay = (e: PointerEvent) => e.preventDefault();           // the keyboard stays up
  const [show, setShow] = useState(false);
  const look = (on: boolean) => { setShow(on); document.getElementById('web-field')?.setAttribute('type', on ? 'text' : 'password'); };
  useEffect(() => { setShow(false); setWhy(''); }, [field.id]);
  const [why, setWhy] = useState('');
  const site = field.login?.site;
  const saved = () => {
    if (!site) return;
    void pick(site).then((k) => { if (typeof k === 'string') setWhy(k); else send({ t: 'login', site, ...k }); }, () => setWhy('No saved password was chosen.'));
  };
  return (
    <div className="web-type web-row" role="group" aria-label="This field">
      <span className="web-fname">{why || field.label || 'Field on the page'}</span>
      {site && canKeep() ? <button type="button" className="chip-btn small" onClick={saved}>Saved</button> : null}
      {field.secret ? <button type="button" className="chip-btn small" aria-pressed={show} onPointerDown={stay} onClick={() => look(!show)}>{show ? 'Hide' : 'Show'}</button> : null}
      {field.filled ? <button type="button" className="chip-btn small" onPointerDown={stay} onClick={() => { send({ t: 'type', text: '', replace: true }); onClear(); }}>Clear</button> : null}
      <button type="button" className="chip-btn small primary" onPointerDown={stay} onClick={() => flush.current(field.next ? 'next' : 'enter')}>{field.next ? 'Next' : 'Enter'}</button>
      <button type="button" className="icon-btn" aria-label="Leave this field" onPointerDown={stay} onClick={() => { flush.current(''); send({ t: 'blur' }); }}><Icon d="M6 6l12 12M18 6 6 18" size={18} /></button>
    </div>
  );
}

/** What he types goes to the page and is not kept: no draft, no autofill, and hidden when the page's own field is hidden. */
function TypeBar({ field, send }: { field: WebField; send: ViewProps['send'] }) {
  const [text, setText] = useState('');
  const [show, setShow] = useState(false);
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  useEffect(() => { ref.current?.focus({ preventScroll: true }); }, []);
  const type = (enter: boolean) => {
    if (text) send({ t: 'type', text, enter }); else if (enter) send({ t: 'key', k: 'Enter' });
    setText('');
  };
  const common = {
    id: 'web-type', ref, className: 'reply-input', value: text, autoComplete: 'off', autoCorrect: 'off', autoCapitalize: 'off', spellCheck: false,
    placeholder: field.filled ? 'Add to what is there' : 'Type here', onChange: (e: { target: { value: string } }) => setText(e.target.value),
  };
  return (
    <form className="web-type" onSubmit={(e) => { e.preventDefault(); type(false); }}>
      <div className="web-row web-type-top">
        <label htmlFor="web-type">{field.label || 'Field on the page'}</label>
        {field.secret ? <button type="button" className="chip-btn small" aria-pressed={show} onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</button> : null}
        {field.filled ? <button type="button" className="chip-btn small" onClick={() => send({ t: 'type', text: '', replace: true })}>Clear</button> : null}
        <button type="button" className="icon-btn" aria-label="Leave this field" onClick={() => send({ t: 'blur' })}><Icon d="M6 6l12 12M18 6 6 18" size={18} /></button>
      </div>
      <div className="web-row">
        {field.multiline && !field.secret ? <textarea rows={2} {...common} />
          : <input type={field.secret && !show ? 'password' : 'text'} inputMode={field.mode ?? 'text'} enterKeyHint="done" {...common} />}
        <button type="submit" className="chip-btn primary" disabled={!text}>Type</button>
        <button type="button" className="chip-btn" aria-label={text ? 'Type and press Enter' : 'Press Enter'} onClick={() => type(true)}><Icon d="M20 5v7H5M9 8l-4 4 4 4" size={20} /></button>
      </div>
    </form>
  );
}

function Options({ field, send }: { field: WebField; send: ViewProps['send'] }) {
  return (
    <section className="web-panel" aria-label={field.label || 'Options'}>
      <div className="web-row web-type-top"><strong>{field.label || 'Choose one'}</strong><button type="button" className="icon-btn" aria-label="Close the list" onClick={() => send({ t: 'blur' })}><Icon d="M6 6l12 12M18 6 6 18" size={18} /></button></div>
      <ul>{field.options?.map((o, i) => <li key={i}><button type="button" aria-pressed={i === field.index} onClick={() => send({ t: 'select', i })}>{o || '(empty)'}</button></li>)}</ul>
    </section>
  );
}

function PageBox({ dialog, send }: { dialog: { type: string; text: string }; send: ViewProps['send'] }) {
  const [text, setText] = useState('');
  return (
    <section className="web-panel" role="alertdialog" aria-label="Message from the page">
      <p>{dialog.text}</p>
      {dialog.type === 'prompt' ? <input className="reply-input" aria-label="Your answer" autoComplete="off" value={text} onChange={(e) => setText(e.target.value)} /> : null}
      <div className="web-row">
        {dialog.type === 'alert' ? null : <button type="button" className="chip-btn" onClick={() => send({ t: 'dialog', ok: false })}>Cancel</button>}
        <button type="button" className="chip-btn primary" onClick={() => send({ t: 'dialog', ok: true, text })}>OK</button>
      </div>
    </section>
  );
}

function Tabs({ meta, send, onClose }: { meta: WebMeta; send: ViewProps['send']; onClose: () => void }) {
  const act = (ev: WebEvent) => { send(ev); onClose(); };
  // The list is asked for while this is open, and not sent otherwise.
  const ask = useRef(send);
  ask.current = send;
  useEffect(() => { ask.current({ t: 'sites', on: true }); return () => ask.current({ t: 'sites', on: false }); }, []);
  return (
    <section className="web-panel" aria-label="Open tabs">
      <div className="web-row">
        <button type="button" className="chip-btn primary" onClick={() => act({ t: 'new' })}>New tab</button>
        <button type="button" className="chip-btn" onClick={() => act({ t: 'forward' })}>Forward</button>
        <button type="button" className="icon-btn web-end" aria-label="Close the list" onClick={onClose}><Icon d="M6 6l12 12M18 6 6 18" size={18} /></button>
      </div>
      <ul>{meta.tabs.map((t) => (
        <li key={t.id} className="web-row">
          <button type="button" aria-pressed={t.id === meta.tab} onClick={() => act({ t: 'tab', id: t.id })}>{t.title || hostOf(t.url) || 'New tab'}<small>{hostOf(t.url)}</small></button>
          <button type="button" className="icon-btn" aria-label={`Close ${t.title || 'tab'}`} onClick={() => send({ t: 'close', id: t.id })}><Icon d="M6 6l12 12M18 6 6 18" size={18} /></button>
        </li>
      ))}</ul>
      <div className="web-row">
        <button type="button" className="chip-btn" onClick={() => act({ t: 'desktop', on: !meta.desktop })}>{meta.desktop ? 'Phone page' : 'Computer page'}</button>
        {meta.start ? null : <button type="button" className="chip-btn" onClick={() => act(meta.pinned ? { t: 'unpin' } : { t: 'pin' })}>{meta.pinned ? 'Remove from start page' : 'Add to start page'}</button>}
      </div>
      {onAndroid() ? <a className="chip-btn web-phone" href={phoneBrowser(meta.tabs.find((t) => t.id === meta.tab)?.url)} onClick={onClose}>Open in the phone browser</a> : null}
      <Signed sites={meta.sites} send={send} />
    </section>
  );
}

function Signed({ sites, send }: { sites: SignedSite[] | undefined; send: ViewProps['send'] }) {
  if (!sites) return null;
  return (
    <>
      <h2 className="web-h">Signed in here</h2>
      {sites.length === 0 ? <p className="mut">No site yet.</p> : (
        <ul>{sites.map((s) => (
          <li key={s.site} className="web-row web-site">
            <span>{s.site}<small>{s.until === 'restart' ? 'As long as the site keeps you signed in' : `Until about ${dayWords(s.until)}, if the site agrees`}</small></span>
            <ConfirmButton label="Sign out" armedLabel="Tap again" ariaLabel={`Sign out of ${s.site}`} onConfirm={() => send({ t: 'signout', site: s.site })} />
          </li>
        ))}</ul>
      )}
      <p className="mut web-small">Signing out here leaves your other devices signed in. Sites see this browser as a new Android phone, so the first sign-in can bring a security alert.</p>
    </>
  );
}

const dayWords = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

function ChatPanel({ msgs, onSay }: { msgs: ChatMsg[]; onSay: (t: string) => void }) {
  const [text, setText] = usePersisted('web-chat');
  const list = useRef<HTMLOListElement>(null);
  const note = chatNote(msgs);
  const partial = chatPartial(msgs);
  const last = msgs[msgs.length - 1];
  const state = chatState(msgs, useClock(last?.by === 'you' && last.status !== 'done'), useChangedAt(last ? `${note}|${partial}` : ''));
  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight }); }, [msgs.length, state, note]);
  // The growing answer is followed only while he is at the end of it.
  useEffect(() => { const l = list.current; if (l && partial && nearEnd(l.scrollTop, l.clientHeight, l.scrollHeight)) l.scrollTo({ top: l.scrollHeight }); }, [partial]);
  const say = () => { const t = outgoing(text); if (t) { onSay(t); setText(''); } };
  return (
    <section className="web-chat" aria-label="Live chat">
      <ol className="bubbles" ref={list}>
        {msgs.length === 0 ? <li className="who">Ask Nexo to read this page or do something on it.</li> : null}
        {msgs.slice(-20).map((m) => (
          <li key={m.id} className={`bubble-wrap ${m.by === 'you' ? 'you' : 'nexo'}`}>{m.text ? <div className="bubble"><Linkified text={m.text} /></div> : <span className="did-chip">Attachment</span>}</li>
        ))}
        {partial ? <Writing text={partial} stopped={state === 'stopped'} /> : null}
        {state === 'unreached' || state === 'stopped' ? <li className="chat-error" role="status">{offText(state)}</li> : state === 'thinking' ? <li className="who" role="status">{note || 'Nexo is thinking'}</li> : state === 'error' ? <li className="chat-error">Nexo did not answer, try again</li> : null}
      </ol>
      <form className="reply-form" onSubmit={(e) => { e.preventDefault(); say(); }}>
        <label className="sr" htmlFor="web-say">Message to Nexo</label>
        <textarea id="web-say" className="reply-input chat-ta" rows={1} placeholder="Ask Nexo about this page" enterKeyHint="enter" autoComplete="off" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => onEnterSend(e, say)} />
        <button type="submit" className="send small" aria-label="Send message" disabled={!text.trim()}><Icon d="M5 12h14M13 6l6 6-6 6" size={20} /></button>
      </form>
    </section>
  );
}

const START: WebState = { direct: false, phase: 'connecting', meta: null, at: null, pics: [], busy: false };

function wireFor(uid: string): Wire {
  const at = (name: string) => doc(db, 'users', uid, 'browser', name);
  const plain = <T,>(d: Record<string, unknown> | undefined): T | null => (d ? { ...d, d: (d.d as Bytes).toUint8Array() } as T : null);
  const warn = (e: Error) => console.warn('[web]', e.message);
  return {
    ...(typeof RTCPeerConnection === 'undefined' ? {} : { line: (on, change) => new Line(on, change) }),
    put: (d) => setDoc(at('client'), { ...d, q: d.q.map((i) => ({ n: i.n, d: Bytes.fromUint8Array(i.d) })) }),
    watchPc: (on) => onSnapshot(at('pc'), (s) => { if (s.exists() || !s.metadata.fromCache) on(plain(s.data())); }, warn),
    putPart: (name, d) => setDoc(at(name), { ...d, d: Bytes.fromUint8Array(d.d) }),
    getPart: async (name) => plain((await getDoc(at(name))).data()),
    watchFrame: (kind, on) => onSnapshot(at(kind), (s) => on(plain(s.data())), warn),
  };
}

/** Opens a session while the tab is on screen. The pages stay open on the PC when he leaves it. */
export function WebTab({ uid }: { uid: string }) {
  const [state, setState] = useState<WebState>(START);
  const [round, setRound] = useState(0);
  const [chatOpen, setChatOpen] = useState(false);
  const [msgs, setMsgs] = useState<ChatMsg[]>([]);
  const session = useRef<WebSession | null>(null);
  const mouse = useRef(window.matchMedia('(hover: hover) and (pointer: fine)').matches && window.innerWidth >= 700).current;
  const size = useRef({ w: Math.min(window.innerWidth, mouse ? 1600 : 1200), h: Math.max(240, window.innerHeight - 150) });
  const [shown, setShown] = useState(() => document.visibilityState === 'visible');

  // A minute in the background ends it, so copying a code from another app does not, and a forgotten phone does.
  useEffect(() => {
    let t = 0;
    const on = () => {
      window.clearTimeout(t);
      if (document.visibilityState === 'visible') setShown(true); else t = window.setTimeout(() => setShown(false), 60_000);
    };
    document.addEventListener('visibilitychange', on);
    return () => { window.clearTimeout(t); document.removeEventListener('visibilitychange', on); };
  }, []);

  useEffect(() => {
    if (!shown) return undefined;
    setState(START);
    const s = new WebSession(wireFor(uid), size.current, setState, mouse);
    s.onLost = () => setRound((n) => n + 1);
    session.current = s;
    void s.start();
    return () => { session.current = null; s.stop(); };
  }, [uid, round, shown, mouse]);

  // The phone's back gesture goes back on the page while there is a page before it, and leaves the tab after that.
  const canBack = useRef(false);
  canBack.current = !!state.meta?.back;
  const live = state.phase === 'live';
  useEffect(() => {
    if (!live || mouse) return undefined;
    const here = window.location.hash;
    window.history.pushState({ web: 1 }, '', here);
    const on = () => {
      if (window.location.hash !== here) return;
      if (canBack.current) { session.current?.send({ t: 'back' }); window.history.pushState({ web: 1 }, '', here); } else window.history.back();
    };
    window.addEventListener('popstate', on);
    return () => window.removeEventListener('popstate', on);
  }, [live, mouse]);

  // a link tapped elsewhere in the app opens in a new page as soon as the browser is live
  useEffect(() => {
    if (state.phase !== 'live') return;
    const url = takePending();
    if (url) { session.current?.send({ t: 'new' }); session.current?.send({ t: 'open', url }); }
  }, [state.phase]);

  useEffect(() => (chatOpen ? watchChat(uid, setMsgs, (e) => console.warn('[chat]', e)) : undefined), [uid, chatOpen]);

  return (
    <WebView state={state} send={(ev) => session.current?.send(ev)} onRetry={() => setRound((n) => n + 1)}
      onSize={(w, h) => { size.current = { w, h }; session.current?.resize(w, h); }}
      msgs={msgs} onSay={(t) => { void sendChat(uid, t, [], 'browser').catch(() => {}); }} chatOpen={chatOpen} onChat={setChatOpen}
      mouse={mouse} onFiles={(id, files) => session.current?.sendFiles(id, files) ?? NO()} onTake={(id) => session.current?.takeFile(id) ?? NO()} />
  );
}
