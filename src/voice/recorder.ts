import { BITS, HOLD_MS, loudness, MAX_MS, micProblem, MIN_MS, pickMime } from './core';

/** `at` is when he began to speak, by the clock: it tells one kept take from another, and what "tomorrow" was. */
export interface Take { blob: Blob; ms: number; mime: string; at?: number }
export type RecState =
  | { at: 'idle' }
  | { at: 'asking' }
  | { at: 'recording'; since: number }
  /** Stopped with something in it: he decides. `why` says what stopped it when he did not. */
  | { at: 'review'; take: Take; why: '' | 'limit' | 'background' | 'mic' }
  | { at: 'problem'; text: string; retry: boolean };

/** What it needs from the browser, so it can be run without one. */
export interface Deps {
  open: () => Promise<MediaStream>;
  make: (s: MediaStream, mime: string) => MediaRecorder;
  mime: () => string;
  now: () => number;
  /** Reads the loudness, or null where the browser cannot. */
  meter: (s: MediaStream) => { read: () => number; stop: () => void } | null;
}

export const browserDeps: Deps = {
  open: () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') return Promise.reject(Object.assign(new Error('unsupported'), { name: 'Unsupported' }));
    return navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  },
  make: (s, mime) => new MediaRecorder(s, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: BITS }),
  mime: () => pickMime((m) => MediaRecorder.isTypeSupported(m)),
  now: () => performance.now(),
  meter: (s) => {
    try {
      const ctx = new AudioContext();
      const a = ctx.createAnalyser();
      a.fftSize = 1024;
      ctx.createMediaStreamSource(s).connect(a);
      void ctx.resume();
      const buf = new Uint8Array(a.fftSize);
      return { read: () => { a.getByteTimeDomainData(buf); return loudness(buf); }, stop: () => { void ctx.close().catch(() => {}); } };
    } catch { return null; }
  },
};

/**
 * One recording at a time. Every way out goes through `finish`, which lets the microphone go: sent, thrown away, the
 * limit, the app put in the background, the microphone taken by a call. Pressing twice does nothing twice.
 */
export class Recorder {
  state: RecState = { at: 'idle' };
  private stream: MediaStream | null = null;
  private rec: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private limit: ReturnType<typeof setTimeout> | undefined;
  private gauge: ReturnType<Deps['meter']> = null;
  private lock: { release: () => Promise<void> } | null = null;
  /** Counts starts, so a microphone that opens after he has given up is let go again. */
  private turn = 0;
  private ending = false;
  private began = 0;

  constructor(private onState: (s: RecState) => void, private d: Deps = browserDeps) {}

  private set(s: RecState): void { this.state = s; this.onState(s); }
  level(): number { return this.gauge?.read() ?? 0; }
  elapsed(): number { return this.state.at === 'recording' ? this.d.now() - this.state.since : this.state.at === 'review' ? this.state.take.ms : 0; }

  async start(): Promise<void> {
    if (this.state.at === 'asking' || this.state.at === 'recording') return;
    const mine = ++this.turn;
    this.set({ at: 'asking' });
    let stream: MediaStream;
    try { stream = await this.d.open(); } catch (e) { if (mine === this.turn) this.set({ at: 'problem', ...micProblem(e) }); return; }
    if (mine !== this.turn) { stream.getTracks().forEach((t) => t.stop()); return; }
    try {
      this.stream = stream;
      this.chunks = [];
      this.ending = false;
      const rec = this.d.make(stream, this.d.mime());
      this.rec = rec;
      rec.ondataavailable = (e) => { if (e.data.size > 0) this.chunks.push(e.data); };
      rec.onerror = () => { void this.stop('mic'); };
      stream.getAudioTracks().forEach((t) => { t.onended = () => { void this.stop('mic'); }; });
      // A slice every second, so what was said is already in hand if the page is stopped.
      rec.start(1000);
    } catch (e) { this.release(); this.set({ at: 'problem', ...micProblem(e) }); return; }
    this.gauge = this.d.meter(stream);
    this.limit = setTimeout(() => { void this.stop('limit'); }, MAX_MS);
    try { void navigator.wakeLock?.request('screen').then((l) => { if (mine === this.turn && this.state.at === 'recording') this.lock = l; else void l.release(); }, () => {}); } catch { /* the screen may go off */ }
    this.began = Date.now();
    this.set({ at: 'recording', since: this.d.now() });
  }

  private release(): void {
    clearTimeout(this.limit);
    this.gauge?.stop();
    this.gauge = null;
    this.stream?.getTracks().forEach((t) => { t.onended = null; t.stop(); });
    this.stream = null;
    this.rec = null;
    void this.lock?.release().catch(() => {});
    this.lock = null;
  }

  /** Ends the recording and gives what was said, or null when there is nothing. A second call gives null too. */
  async stop(why: 'sent' | 'limit' | 'background' | 'mic' = 'sent'): Promise<Take | null> {
    if (this.state.at === 'review' && why === 'sent') { const { take } = this.state; this.set({ at: 'idle' }); return take; }
    if (this.state.at !== 'recording' || this.ending) return null;
    this.ending = true;
    const ms = this.elapsed();
    const rec = this.rec;
    const mine = this.turn;
    if (rec && rec.state !== 'inactive') {
      await new Promise<void>((done) => {
        const t = setTimeout(done, 1500);
        rec.onstop = () => { clearTimeout(t); done(); };
        try { rec.stop(); } catch { clearTimeout(t); done(); }
      });
    }
    if (mine !== this.turn) return null;
    const mime = rec?.mimeType || this.chunks[0]?.type || 'audio/webm';
    const blob = new Blob(this.chunks, { type: mime });
    this.release();
    this.chunks = [];
    if (ms < MIN_MS || blob.size === 0) { this.set(why === 'mic' ? { at: 'problem', ...micProblem({ name: 'NotReadableError' }) } : { at: 'idle' }); return null; }
    const take: Take = { blob, ms, mime, at: this.began };
    this.set(why === 'sent' ? { at: 'idle' } : { at: 'review', take, why });
    return why === 'sent' ? take : null;
  }

  /** Throws it away, whatever it was doing. */
  cancel(): void {
    this.turn += 1;
    const rec = this.rec;
    if (rec && rec.state !== 'inactive') { rec.onstop = null; try { rec.stop(); } catch { /* already stopped */ } }
    this.release();
    this.chunks = [];
    if (this.state.at !== 'idle') this.set({ at: 'idle' });
  }
}

/** Whether letting go of the button sends (he held it), or leaves it recording (he tapped it). */
export const letGoSends = (downMs: number): boolean => downMs >= HOLD_MS;
