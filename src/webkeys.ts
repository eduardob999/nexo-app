import type { WebEvent } from './websession';

/** What a key pressed over the page does: goes to the page, copies from it, or stays with his own browser. */
export type KeyMove = { send: WebEvent[] } | 'leave' | null;

const NAMED = new Set(['Enter', 'Backspace', 'Delete', 'Tab', 'Escape', 'ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown', 'F2']);
/** Shortcuts that belong to the page. The rest (a new tab, reload, zoom) stay with his browser. */
const LETTERS = new Set(['a', 'z', 'y', 'b', 'i', 'u', 'k', 'f']);

export function keyMove(e: { key: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }): KeyMove {
  const ctrl = e.ctrlKey || e.metaKey;
  const letter = e.key.toLowerCase();
  if (e.key === 'F6') return 'leave';
  if (ctrl && !e.altKey && letter === 'c') return { send: [{ t: 'copy' }] };
  if (ctrl && !e.altKey && letter === 'x') return { send: [{ t: 'copy' }, { t: 'key', k: 'Control+x' }] };
  const mods = `${ctrl ? 'Control+' : ''}${e.shiftKey ? 'Shift+' : ''}`;
  if (ctrl && !e.altKey && LETTERS.has(letter)) return { send: [{ t: 'key', k: `${mods}${letter}` }] };
  if (NAMED.has(e.key) && !e.altKey) return { send: [{ t: 'key', k: `${mods}${e.key}` }] };
  return null;
}

/** Letters typed close together go as one, in order with the keys between them, and a held key counts instead of repeating. */
export class Typed {
  private text = '';
  private key: { k: string; n: number } | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  constructor(private out: (ev: WebEvent) => void, private wait = 90) {}
  add(text: string): void { this.flushKey(); this.text += text; this.later(); }
  press(ev: WebEvent): void {
    this.flushText();
    if (ev.t !== 'key') { this.flushKey(); this.out(ev); return; }
    if (this.key && this.key.k !== ev.k) this.flushKey();
    this.key = { k: ev.k, n: (this.key?.n ?? 0) + 1 };
    if (this.key.n >= 40) this.flushKey(); else this.later();
  }
  flush(): void { clearTimeout(this.timer); this.flushText(); this.flushKey(); }
  private later(): void { clearTimeout(this.timer); this.timer = setTimeout(() => this.flush(), this.wait); }
  private flushText(): void { const text = this.text; this.text = ''; if (text) this.out({ t: 'type', text }); }
  private flushKey(): void { const k = this.key; this.key = null; if (k) this.out({ t: 'key', k: k.k, ...(k.n > 1 ? { n: k.n } : {}) }); }
}
