import { useLayoutEffect, ViewTransition, type ReactNode } from 'react';
import { placeScroll } from '../nav';

const SCREEN_IN = { forward: 'nav-in', back: 'nav-in-back', default: 'none' };
const SCREEN_OUT = { forward: 'nav-out', back: 'nav-out-back', default: 'none' };
const TITLE = { forward: 'nav-title', back: 'nav-title', default: 'none' };

/** One screen. It moves only on a change of screen (the types are set in useRoute), never on data or typing. */
export function MoveScreen({ children }: { children: ReactNode }) {
  useLayoutEffect(() => {
    const was = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    const stop = placeScroll();
    return () => { stop(); window.history.scrollRestoration = was; };
  }, []);
  return <ViewTransition enter={SCREEN_IN} exit={SCREEN_OUT} default="none">{children}</ViewTransition>;
}

/** The title that travels from a card's row to the top of the card. */
export function MoveTitle({ id, children }: { id: string; children: ReactNode }) {
  return <ViewTransition name={`card-title-${id.replace(/[^\w-]/g, '_')}`} share={TITLE} default="none">{children}</ViewTransition>;
}
