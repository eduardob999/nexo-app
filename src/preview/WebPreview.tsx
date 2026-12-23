import { useState } from 'react';
import type { ChatMsg } from '../chatlogic';
import { WebView } from '../Web';
import type { WebMeta, WebState } from '../websession';

/** An invented page, drawn here, so the preview needs no PC and no session. */
const PAGE = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="780" height="1300" viewBox="0 0 390 650" font-family="sans-serif">
<rect width="390" height="650" fill="#fff"/><rect width="390" height="56" fill="#1d5a85"/><text x="16" y="35" fill="#fff" font-size="20">Example Library</text>
<text x="16" y="110" font-size="24">Sign in</text><text x="16" y="150" font-size="14">Card number</text><rect x="16" y="160" width="358" height="44" fill="none" stroke="#999"/>
<text x="28" y="188" font-size="16">1234</text><text x="16" y="450" font-size="14">Password</text><rect x="16" y="460" width="358" height="44" fill="none" stroke="#1d5a85" stroke-width="2"/>
<rect x="16" y="530" width="120" height="44" fill="#1d5a85"/><text x="50" y="558" fill="#fff" font-size="16">Sign in</text></svg>`)}`;
const MSGS: ChatMsg[] = [
  { id: '1', by: 'you', text: 'Renew the two books due on Friday', ts: '2026-11-05T09:00:00Z', status: 'done' },
  { id: '2', by: 'nexo', text: 'The site asks for your password first. Type it in the page and press Continue.', ts: '2026-11-05T09:01:00Z' },
];

export function WebPreview({ which }: { which: string }) {
  const [chat, setChat] = useState(which === 'web-chat');
  const base: WebMeta = { tabs: [{ id: 1, title: 'Example Library', url: 'https://www.library.example/login' }, { id: 2, title: 'Timetable', url: 'https://bus.example/' }], tab: 1, w: 390, h: 650 };
  const password = { kind: 'text' as const, label: 'Password', y: 460, h: 44, secret: true };
  const meta: WebMeta = which === 'web-type' ? { ...base, field: password }
    : which === 'web-ask' ? { ...base, field: password, ask: { id: 'a', kind: 'input', text: 'Type your password and press Sign in, then Continue.' } }
      : which === 'web-allow' ? { ...base, ask: { id: 'a', kind: 'allow', text: 'Nexo wants to press "Renew" on library.example.' } }
        : which === 'web-select' ? { ...base, field: { kind: 'select', label: 'Branch', y: 160, h: 44, index: 1, options: ['North', 'Central', 'South'] } }
          : which === 'web-box' ? { ...base, dialog: { type: 'confirm', text: 'Leave without saving?' } }
            : { ...base, ...(which === 'web-notice' ? { notice: 'Downloads are not kept here.' } : {}) };
  const state: WebState = which === 'web-silent' ? { phase: 'silent', meta: null, frame: null, busy: false } : { phase: 'live', meta, frame: PAGE, busy: false };
  return <WebView state={state} send={() => {}} onSize={() => {}} onRetry={() => {}} msgs={MSGS} onSay={() => {}} chatOpen={chat} onChat={setChat} />;
}
