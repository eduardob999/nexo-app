import { GoogleAuthProvider, onAuthStateChanged, reauthenticateWithPopup } from 'firebase/auth';
import { Bytes, doc, getDocFromServer, onSnapshot, setDoc } from 'firebase/firestore';
import { auth, db } from './firebase';
import { takeBack, viaPc, type PcWire, type UploadDoc } from './pcupload';
import { NeedsTap, type QueueItem } from './uploadqueue';

const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const FOLDER_NAME = 'Nexo attachments';
const TOKEN_KEY = 'nexo.drive.token';
const FOLDER_KEY = 'nexo.drive.folder';

interface Token { value: string; until: number }

function readToken(): Token | null {
  try {
    const raw = localStorage.getItem(TOKEN_KEY);
    if (!raw) return null;
    const t = JSON.parse(raw) as Token;
    return t.until > Date.now() + 60_000 ? t : null;
  } catch { return null; }
}

const LINK_KEY = 'nexo.drive.linked';

function isLinked(): boolean {
  try { return localStorage.getItem(LINK_KEY) === '1'; } catch { return false; }
}
function setLinked(on: boolean): void {
  try { if (on) localStorage.setItem(LINK_KEY, '1'); else localStorage.removeItem(LINK_KEY); } catch { /* private window */ }
}

const PC_KEY = 'nexo.drive.pc';

/** Whether his PC can save files to Drive for the person signed in here. Remembered, so it is known before the first answer of a session. */
function pcReady(): boolean {
  try { const u = auth.currentUser?.uid; return u !== undefined && localStorage.getItem(PC_KEY) === u; } catch { return false; }
}

/** Follow what the PC says about itself (PM/relaunch/drive_up.py). Only his account has that document; anyone else uploads as before. */
export function watchPc(): () => void {
  let stop: (() => void) | null = null;
  const off = onAuthStateChanged(auth, (user) => {
    stop?.();
    stop = user ? onSnapshot(doc(db, 'users', user.uid, 'meta', 'uploads'), (s) => {
      if (!s.exists() && s.metadata.fromCache) return;
      try { if (s.data()?.ready === true) localStorage.setItem(PC_KEY, user.uid); else localStorage.removeItem(PC_KEY); } catch { /* private window */ }
    }, () => undefined) : null;
  });
  return () => { off(); stop?.(); };
}

/** Firestore keeps a write for ever while there is no signal. The queue has to be told, so it can try again later. */
function soon<T>(p: Promise<T>, ms = 60_000): Promise<T> {
  return new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error('No connection')), ms);
    p.then((v) => { clearTimeout(t); res(v); }, (e: unknown) => { clearTimeout(t); rej(e instanceof Error ? e : new Error(String(e))); });
  });
}

function pcWire(uid: string): PcWire {
  const at = (id: string) => doc(db, 'users', uid, 'uploads', id);
  return {
    read: async (id) => {
      const s = await soon(getDocFromServer(at(id)), 15_000).catch((e: unknown) => { throw (e as { code?: string }).code === 'unavailable' ? new Error('No connection') : e; });
      return s.exists() ? s.data() as UploadDoc : null;
    },
    putPart: (name, d, when) => soon(setDoc(doc(db, 'users', uid, 'uploadparts', name), { d: Bytes.fromUint8Array(d), at: when })),
    write: (id, d) => soon(setDoc(at(id), d, { merge: d.state === 'cancelled' })),
    watch: (id, cb) => onSnapshot(at(id), (s) => cb(s.exists() ? s.data() as UploadDoc : null), () => undefined),
  };
}

/**
 * True once Drive has been connected on this device, even when the hour-long token has lapsed, so the attach
 * buttons stay on screen and a new token is fetched when it is needed. It turns false again only when a
 * refresh fails, which is when the Connect button has to come back.
 */
export function driveReady(): boolean { return pcReady() || readToken() !== null || isLinked(); }

/**
 * What Google's sign-in popup says when it fails, in words that mean something. The raw text is
 * "Firebase: Error (auth/popup-closed-by-user)", which reads like the app is broken when he only closed the window.
 */
export function friendlyAuthError(e: unknown): string {
  const text = e instanceof Error ? e.message : String(e);
  if (/popup-closed|cancelled-popup|user-cancelled/i.test(text)) return 'The Google window was closed before it finished. Your files are saved, tap Finish now to try again.';
  if (/popup-blocked/i.test(text)) return 'The phone blocked the Google window. Your files are saved, tap Finish now.';
  if (/network|failed to fetch|offline/i.test(text)) return 'No connection. Your files are saved and will go when you are back online.';
  return 'Google did not finish. Your files are saved, tap Finish now to try again.';
}

let inflight: Promise<string> | null = null;

/**
 * One Google popup for a fresh token. Google keeps the grant, and the account hint skips the account picker, so
 * after the first consent this opens and closes by itself. Needs a tap or a click in progress: browsers block popups otherwise.
 * Concurrent callers share the same popup.
 */
function refreshToken(): Promise<string> {
  if (inflight) return inflight;
  inflight = (async () => {
    const user = auth.currentUser;
    if (!user) throw new Error('Not signed in');
    const provider = new GoogleAuthProvider();
    provider.addScope(SCOPE);
    if (user.email) provider.setCustomParameters({ login_hint: user.email });
    const result = await reauthenticateWithPopup(user, provider).catch((e: unknown) => { throw new Error(friendlyAuthError(e)); });
    const token = GoogleAuthProvider.credentialFromResult(result)?.accessToken;
    if (!token) throw new Error('Google did not give access to Drive');
    try { localStorage.setItem(TOKEN_KEY, JSON.stringify({ value: token, until: Date.now() + 55 * 60_000 } satisfies Token)); } catch { /* private window */ }
    setLinked(true);
    return token;
  })().finally(() => { inflight = null; });
  return inflight;
}

/** The Connect Google Drive button. */
export async function connectDrive(): Promise<void> { await refreshToken(); }

/** Start getting a new token now, from inside a tap, so the upload that follows finds it ready. Never throws. */
export function warmDrive(): void {
  if (!pcReady() && isLinked() && readToken() === null) refreshToken().catch(() => setLinked(false));
}

/** A usable token: the stored one, or a fresh one when Drive was connected before. */
async function driveToken(interactive: boolean): Promise<string> {
  const t = readToken();
  if (t) return t.value;
  if (!isLinked()) throw new NeedsTap('Connect Google Drive first');
  // Unattended work (a retry on resume) must never open Google's window: it would be blocked, or flash a blank page.
  if (!interactive) throw new NeedsTap();
  try { return await refreshToken(); } catch (e) { if (!(e instanceof Error && /Finish now|closed|blocked|connection/i.test(e.message))) setLinked(false); throw e; }
}

async function api(url: string, init: RequestInit, token: string): Promise<Response> {
  const res = await fetch(url, { ...init, headers: { ...(init.headers ?? {}), Authorization: `Bearer ${token}` } });
  if (res.status === 401) { try { localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ } }
  if (!res.ok) throw new Error(`Drive said ${res.status}`);
  return res;
}

async function folderId(token: string): Promise<string> {
  try { const cached = localStorage.getItem(FOLDER_KEY); if (cached) return cached; } catch { /* ignore */ }
  const q = encodeURIComponent(`name='${FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
  const found = (await (await api(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)&spaces=drive`, {}, token)).json()) as { files?: { id: string }[] };
  let id = found.files?.[0]?.id;
  if (!id) {
    const made = (await (await api('https://www.googleapis.com/drive/v3/files?fields=id', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: FOLDER_NAME, mimeType: 'application/vnd.google-apps.folder' }),
    }, token)).json()) as { id: string };
    id = made.id;
  }
  try { localStorage.setItem(FOLDER_KEY, id); } catch { /* ignore */ }
  return id;
}

/** A small JPEG of an image for lists and the thread, or undefined for other file types. */
export async function makeThumb(file: File, max = 1024): Promise<string | undefined> {
  if (!file.type.startsWith('image/')) return undefined;
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bmp.width * k);
    canvas.height = Math.round(bmp.height * k);
    canvas.getContext('2d')?.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.7);
  } catch { return undefined; }
}

export interface Uploaded { id: string; name: string; type: string; size: number; driveId: string; viewUrl: string }

/**
 * How a queued file gets to Drive: through his PC when it can, which opens no window. `direct` is the tap on "Finish now"
 * after the PC did not manage it. Marks the item when the PC was asked, so that it is asked to leave the file before the app sends it.
 */
export async function sendToDrive(item: QueueItem, file: File, interactive: boolean, direct: boolean): Promise<Uploaded> {
  if (pcReady() && !direct) {
    item.pc = true;
    return viaPc(pcWire(item.uid), item.id, file, interactive ? 25_000 + file.size / 500 : 5_000, interactive);
  }
  if (item.pc) {
    await driveToken(interactive);   // first, while the tap still counts: the browser opens Google's window only then
    const had = await takeBack(pcWire(item.uid), item.id);
    item.pc = false;
    if (had) return had;
  }
  return uploadToDrive(file, interactive);
}

/** Upload one file into the Nexo folder of his Drive. Throws if the token is missing or Drive refuses. */
async function uploadToDrive(file: File, interactive: boolean): Promise<Uploaded> {
  const token = await driveToken(interactive);
  const folder = await folderId(token);
  const boundary = `nexo${Math.random().toString(36).slice(2)}`;
  const meta = JSON.stringify({ name: file.name || 'attachment', parents: [folder] });
  const body = new Blob([`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\nContent-Type: ${file.type || 'application/octet-stream'}\r\n\r\n`, file, `\r\n--${boundary}--`]);
  const res = (await (await api('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,size,webViewLink', {
    method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body,
  }, token).catch((e: unknown) => {
    // The remembered folder was deleted in Drive: forget it, so the next try finds or makes one instead of failing for ever.
    if (e instanceof Error && /\b404$/.test(e.message)) try { localStorage.removeItem(FOLDER_KEY); } catch { /* ignore */ }
    throw e;
  })).json()) as { id: string; name: string; mimeType: string; size?: string; webViewLink?: string };
  return { id: `f${res.id.slice(0, 10)}`, name: res.name, type: res.mimeType, size: Number(res.size ?? file.size), driveId: res.id, viewUrl: res.webViewLink ?? `https://drive.google.com/file/d/${res.id}/view` };
}
