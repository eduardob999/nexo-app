import { useSyncExternalStore } from 'react';

/** From this width there is room for the sidebar, the list and the open card side by side. A phone or a tablet never gets here. */
export const WIDE = '(min-width: 1100px)';

const query = (): MediaQueryList | null => (typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(WIDE) : null);
export function useWide(): boolean {
  return useSyncExternalStore((f) => { const q = query(); q?.addEventListener('change', f); return () => q?.removeEventListener('change', f); }, () => query()?.matches ?? false, () => false);
}

/** The screens that are a list of cards, so a card opens beside them. */
export type ListName = 'today' | 'upcoming' | 'nexo';
export const isList = (name: string): name is ListName => name === 'today' || name === 'upcoming' || name === 'nexo';
export const listHref = (l: ListName): string => (l === 'today' ? '#/' : `#/${l}`);
