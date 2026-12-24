import { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from './firebase';

interface Asked { card?: string; text?: string }

/** On a card whose work is waiting for him to sign in somewhere: one tap to the page. Written by the PC while the request is open. */
export function WebAsk({ uid, cardId }: { uid: string; cardId: string }) {
  const [asked, setAsked] = useState<Asked | null>(null);
  useEffect(() => onSnapshot(doc(db, 'users', uid, 'browser', 'ask'), (s) => setAsked(s.exists() ? (s.data() as Asked) : null), () => setAsked(null)), [uid]);
  return asked?.card === cardId ? <WebAskStrip text={asked.text ?? ''} /> : null;
}

export function WebAskStrip({ text }: { text: string }) {
  return (
    <section className="signin" aria-label="Nexo needs you to sign in">
      <p>{text || 'Nexo needs you to sign in.'}</p>
      <a className="chip-btn primary" href="#/web">Sign in</a>
    </section>
  );
}
