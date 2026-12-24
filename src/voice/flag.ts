/** Set while a note is under way, so the app asks Firestore about notes only then. */
const FLAG = 'nexo-voice-open';
export const VOICE_EVENT = 'nexo:voice';
export function voiceOpen(): boolean { try { return window.localStorage.getItem(FLAG) !== null; } catch { return true; } }
export function setVoiceOpen(on: boolean): void {
  try { if (on) window.localStorage.setItem(FLAG, '1'); else window.localStorage.removeItem(FLAG); } catch { /* storage blocked: asked every time */ }
  if (on) window.dispatchEvent(new Event(VOICE_EVENT));
}
