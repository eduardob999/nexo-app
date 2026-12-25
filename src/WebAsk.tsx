import { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from './firebase';

interface Asked { card?: string; text?: string; kind?: string }

/** Where work waits for him, on its card or in the chat (`cardId` ''): what exactly, and one tap to the page. Written by the PC while the request is open. */
export function WebAsk({ uid, cardId }: { uid: string; cardId: string }) {
  const [asked, setAsked] = useState<Asked | null>(null);
  useEffect(() => onSnapshot(doc(db, 'users', uid, 'browser', 'ask'), (s) => setAsked(s.exists() ? (s.data() as Asked) : null), () => setAsked(null)), [uid]);
  return asked && (asked.card ?? '') === cardId ? <WebAskStrip text={asked.text ?? ''} kind={asked.kind} /> : null;
}

export function WebAskStrip({ text, kind }: { text: string; kind?: string | undefined }) {
  const allow = kind === 'allow';
  return (
    <section className="askstrip" aria-label={allow ? 'Nexo needs your approval' : 'Nexo needs you to sign in'}>
      <p>{text || 'Nexo needs you to sign in.'}</p>
      <a className="chip-btn primary" href="#/web">{allow ? 'Look and allow' : 'Sign in'}</a>
    </section>
  );
}
