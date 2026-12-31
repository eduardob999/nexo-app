import { hasStopped, ms, UNREACHED_MS } from './alive';

export type ChatStatus = 'new' | 'working' | 'done' | 'error';

export interface ChatFile { name: string; type: string; data: string }

export interface ChatMsg {
  id: string;
  by: 'you' | 'nexo';
  text: string;
  ts: string;
  status?: ChatStatus;
  route?: 'answer' | 'act' | 'call';
  did?: string[];
  files?: ChatFile[];
  /** What Nexo is doing right now, on the message it is working on. */
  note?: string;
  /** The answer as it is being written, on the message it answers. Gone when a tool starts and at the end. */
  partial?: string | undefined;
  /** The PC writes this once a minute while it works on the message. */
  beatAt?: string;
  /** On an answer: the message it answers. */
  to?: string;
}

/** Oldest first, newest at the bottom. Messages with the same time keep their id order so the list does not shuffle. */
export function sortChat(msgs: ChatMsg[]): ChatMsg[] {
  return [...msgs].sort((a, b) => {
    const t = Date.parse(a.ts) - Date.parse(b.ts);
    if (Number.isNaN(t) || t === 0) return a.id.localeCompare(b.id, undefined, { numeric: true });
    return t;
  });
}

const answered = (msgs: ChatMsg[], id: string): boolean => msgs.some((m) => m.by === 'nexo' && m.to === id);

/**
 * What the typing area should show, decided from his latest message. `unreached`: the PC never took it. `stopped`: it did,
 * and gives no sign since. `changed` is when the message last changed on this screen, which is a sign too.
 */
export function chatState(msgs: ChatMsg[], now: number, changed = 0): 'thinking' | 'unreached' | 'stopped' | 'error' | 'idle' {
  for (let i = msgs.length - 1; i >= 0; i -= 1) {
    const m = msgs[i] as ChatMsg;
    if (m.by !== 'you') continue;
    if (m.status === 'new' || m.status === 'working') {
      if (answered(msgs, m.id)) return 'idle';     // the answer lands a moment before the message is marked done
      if (m.status === 'new') return now - ms(m.ts) > UNREACHED_MS ? 'unreached' : 'thinking';
      const signs = msgs.flatMap((x) => (x.by === 'nexo' ? [ms(x.ts)] : [ms(x.beatAt)]));
      return hasStopped(m, now, Math.max(changed, ...signs)) ? 'stopped' : 'thinking';
    }
    if (m.status === 'error') return 'error';
    return 'idle';
  }
  return 'idle';
}

/** A message is one Firestore document, which holds about 1 MB, so its attachments must fit together. */
export const CHAT_FILES_LIMIT = 950_000;
export function filesFit(files: ChatFile[]): boolean {
  return files.reduce((n, f) => n + f.data.length + f.name.length, 0) <= CHAT_FILES_LIMIT;
}

/** What Nexo says it is doing for the message still in progress, if anything. */
export function chatNote(msgs: ChatMsg[]): string {
  return [...msgs].reverse().find((m) => m.by === 'you' && m.status === 'working')?.note ?? '';
}

/** The answer being written, if any. It can belong to an earlier message than the latest, which then waits its turn. */
export function chatPartial(msgs: ChatMsg[]): string {
  return msgs.find((m) => m.by === 'you' && m.status === 'working' && m.partial && !answered(msgs, m.id))?.partial ?? '';
}

/** The text to send, or null when there is nothing worth sending. */
export function outgoing(text: string): string | null {
  const t = text.trim();
  return t ? t : null;
}

export const CHAT_SUGGESTIONS = ['What is left today?', 'Add a task: ', 'When do I need to leave tomorrow?'] as const;

/**
 * The files a paste or a drop brought: `files`, or the file items where a browser only fills those. Text copied from a
 * document often carries a picture of itself, so pictures beside plain text are left alone and the text is pasted.
 */
export function incomingFiles(data: Pick<DataTransfer, 'files' | 'items' | 'getData'> | null | undefined): File[] {
  if (!data) return [];
  let files = Array.from(data.files ?? []);
  if (files.length === 0) files = Array.from(data.items ?? []).filter((i) => i.kind === 'file').map((i) => i.getAsFile()).filter((f): f is File => !!f);
  if (files.every((f) => f.type.startsWith('image/')) && data.getData('text/plain').trim()) return [];
  return files;
}

/** How close to the end still counts as reading the newest message. */
export const NEAR_END_PX = 80;
export const nearEnd = (scrollY: number, viewport: number, height: number): boolean => height - scrollY - viewport <= NEAR_END_PX;
