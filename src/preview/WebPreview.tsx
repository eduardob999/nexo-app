import { useRef, useState } from 'react';
import type { ChatMsg } from '../chatlogic';
import { WebView } from '../Web';
import { hold, type Pic, type Place, type WebEvent, type WebMeta, type WebState } from '../websession';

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
  if (which === 'web-scroll') return <ScrollPreview base={base} />;
  return <WebView state={state} send={(ev) => { sentEvents.push(ev); }} onSize={() => {}} onRetry={() => {}} msgs={MSGS} onSay={() => {}} chatOpen={chat} onChat={setChat} mouse={which === 'web-pc'}
    onFiles={async (id, files) => { sentEvents.push({ t: 'files', id, files: files.map((f) => ({ name: f.name, type: f.type, parts: [f.size] })) }); }}
    onTake={async () => new Blob(['hello'])} />;
}
