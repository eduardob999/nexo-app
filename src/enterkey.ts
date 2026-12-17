/** With a keyboard and mouse Enter sends and Shift+Enter breaks the line; on a touch screen Enter always breaks the line. */
export function entersSend(e: { key: string; shiftKey: boolean; isComposing?: boolean; keyCode?: number }, desktop: boolean): boolean {
  // An IME (Japanese input) uses Enter to accept the conversion, which must never send.
  return desktop && e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229;
}

export const isDesktop = (): boolean => typeof window.matchMedia === 'function' && window.matchMedia('(hover: hover) and (pointer: fine)').matches;

export function onEnterSend(e: { key: string; shiftKey: boolean; nativeEvent: KeyboardEvent; preventDefault: () => void }, send: () => void): void {
  if (!entersSend({ key: e.key, shiftKey: e.shiftKey, isComposing: e.nativeEvent.isComposing, keyCode: e.nativeEvent.keyCode }, isDesktop())) return;
  e.preventDefault();
  send();
}
