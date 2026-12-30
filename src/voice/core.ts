/** Voice notes, the parts with no microphone, no screen and no Firestore in them. */
import type { ComposeInput } from '../addmodel';

/** Three minutes. At this bitrate that is about half a megabyte. */
export const MAX_MS = 180_000;
/** Shorter than this is a slip of the finger. */
export const MIN_MS = 700;
/** Longer than this on the button and letting go sends. A shorter press leaves it recording until he taps. */
export const HOLD_MS = 450;
/** How far the finger moves to the left before letting go throws it away. */
export const CANCEL_PX = 90;
export const BITS = 24_000;
/** A Firestore document holds under 1 MiB, and this leaves room for its other fields. */
export const PART_BYTES = 700_000;
/** Above this he is told, rather than have a write that the server refuses. */
export const MAX_BYTES = 8_000_000;

export type VoiceStatus = 'new' | 'working' | 'done' | 'error';
export interface VoiceTarget { kind: 'card' | 'reply'; cardId: string; title?: string }
/** users/{uid}/voice/{id}. The sound is in its `parts`, which the PC deletes once it is text. */
export interface VoiceNote {
  id: string;
  ts: string;
  /** When he said it. `ts` moves with every try, and "tomorrow" must not. */
  spokenAt?: string;
  status: VoiceStatus;
  /** Shown to him until he puts it away. */
  open: boolean;
  seconds: number;
  mime: string;
  parts: number;
  kind: 'card' | 'reply';
  cardId: string;
  /** The entry the text becomes. Chosen here, so a second try can never make a second one. */
  entryId: string;
  /** What was set in the form when he spoke. */
  day?: string;
  hand?: NonNullable<ComposeInput['hand']>;
  text?: string;
  title?: string;
  lang?: string;
  error?: string;
  tries?: number;
  /** The write is still only on this phone. */
  local?: boolean;
}

/** Another try at the same words. */
export const retryFields = (n: Pick<VoiceNote, 'ts' | 'spokenAt'>, now = new Date()) => ({ status: 'new' as const, error: '', ts: now.toISOString(), spokenAt: n.spokenAt ?? n.ts });

export const clockText = (ms: number): string => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

export function pickMime(supported: (m: string) => boolean): string {
  return ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4', 'audio/webm'].find(supported) ?? '';
}

export function splitBytes(b: Uint8Array, size = PART_BYTES): Uint8Array[] {
  const out: Uint8Array[] = [];
  for (let i = 0; i < b.length; i += size) out.push(b.slice(i, i + size));
  return out;
}

/** Loudness from 0 to 1 of one frame of samples, on a scale where ordinary speech reaches the upper half. */
export function loudness(samples: ArrayLike<number>): number {
  let sum = 0;
  for (let i = 0; i < samples.length; i += 1) { const v = ((samples[i] ?? 128) - 128) / 128; sum += v * v; }
  const rms = Math.sqrt(sum / Math.max(1, samples.length));
  return Math.max(0, Math.min(1, (20 * Math.log10(rms || 1e-6) + 55) / 52));
}

/** What to say when the microphone does not open. */
export function micProblem(e: unknown): { text: string; retry: boolean } {
  const name = (e as { name?: string } | null)?.name ?? '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return { text: 'Nexo may not use the microphone. Allow it in the site settings (the icon beside the address, or App info, Permissions), then try again.', retry: true };
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return { text: 'No microphone was found on this device.', retry: true };
  if (name === 'NotReadableError' || name === 'AbortError') return { text: 'Another app is using the microphone. Close it and try again.', retry: true };
  if (name === 'Unsupported') return { text: 'This browser cannot record sound.', retry: false };
  return { text: 'The microphone did not start.', retry: true };
}

/** After this with no answer the PC is taken to be off. It picks a note up in a second or two. */
export const UNHEARD_MS = 45_000;

/** The line under a note that is not text yet. */
export function noteLine(n: VoiceNote, now: number, online = true): string {
  if (n.status === 'done') return '';
  if (n.status === 'error') return n.error || 'It could not be turned into text.';
  if (n.local) return online ? 'Sending' : 'Offline, kept on this phone. It is sent when there is a connection.';
  if (n.status === 'working') return 'Turning it into text';
  return now - Date.parse(n.ts) > UNHEARD_MS ? 'Waiting for the PC. It becomes text when the PC is on.' : 'Sent, turning it into text';
}

/** Whether something is happening to it now, on the network or on the PC. */
export const moving = (n: VoiceNote, now: number, online = true): boolean => n.status === 'working' || (n.status === 'new' && (n.local ? online : now - Date.parse(n.ts) <= UNHEARD_MS));

/** Notes to show, newest first. A finished one leaves by itself after a while; one that failed stays. */
export function openNotes(list: VoiceNote[], now: number, keepMs = 15 * 60_000): VoiceNote[] {
  return list.filter((n) => n.open && (n.status !== 'done' || now - Date.parse(n.ts) < keepMs)).sort((a, b) => b.ts.localeCompare(a.ts));
}
