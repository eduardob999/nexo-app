import { describe, expect, it, vi } from 'vitest';
import { clockText, loudness, micProblem, noteLine, openNotes, pickMime, splitBytes, type VoiceNote, retryFields } from './core';
import { letGoSends, Recorder, type Deps, type RecState } from './recorder';

const note = (more: Partial<VoiceNote> = {}): VoiceNote => ({ id: 'a', ts: '2026-11-02T03:00:00.000Z', status: 'new', open: true, seconds: 3, mime: 'audio/webm', parts: 1, kind: 'card', cardId: 'a', entryId: '1', ...more });
const T = Date.parse('2026-11-02T03:00:00.000Z');

describe('small parts', () => {
  it('split and join without losing a byte', () => {
    const b = Uint8Array.from({ length: 1700 }, (_, i) => i % 251);
    const p = splitBytes(b, 700);
    expect(p.map((x) => x.length)).toEqual([700, 700, 300]);
    expect(p.flatMap((x) => [...x])).toEqual([...b]);
  });
  it('time, type and loudness', () => {
    expect(clockText(65_400)).toBe('1:05');
    expect(pickMime((m) => m === 'audio/mp4')).toBe('audio/mp4');
    expect(pickMime(() => false)).toBe('');
    expect(loudness([128, 128])).toBe(0);
    expect(loudness([0, 255])).toBe(1);
  });
  it('a held button sends, a tapped one goes on', () => { expect(letGoSends(120)).toBe(false); expect(letGoSends(900)).toBe(true); });
  it('says what is wrong with the microphone', () => {
    expect(micProblem({ name: 'NotAllowedError' }).text).toMatch(/may not use the microphone/);
    expect(micProblem({ name: 'NotFoundError' }).text).toMatch(/No microphone/);
    expect(micProblem({ name: 'Unsupported' }).retry).toBe(false);
    expect(micProblem(null).text).toMatch(/did not start/);
  });
});

describe('the line under a note', () => {
  it('follows it from the phone to the PC', () => {
    expect(noteLine(note({ local: true }), T, false)).toMatch(/^Offline/);
    expect(noteLine(note({ local: true }), T)).toBe('Sending');
    expect(noteLine(note(), T + 5000)).toMatch(/^Sent/);
    expect(noteLine(note(), T + 60_000)).toMatch(/^Waiting for the PC/);
    expect(noteLine(note({ status: 'working' }), T)).toBe('Turning it into text');
    expect(noteLine(note({ status: 'error', error: 'No speech was heard.' }), T)).toBe('No speech was heard.');
  });
  it('a finished note leaves, a failed one stays', () => {
    const l = [note({ status: 'done' }), note({ id: 'b', status: 'error' }), note({ id: 'c', open: false })];
    expect(openNotes(l, T + 60_000).map((n) => n.id)).toEqual(['a', 'b']);
    expect(openNotes(l, T + 3_600_000).map((n) => n.id)).toEqual(['b']);
  });
});

describe('the recorder', () => {
  function rig(over: Partial<Deps> = {}) {
    let now = 0; const stopped: string[] = []; const states: RecState[] = [];
    const track = { stop: () => { stopped.push('track'); }, onended: null as null | (() => void) };
    const stream = { getTracks: () => [track], getAudioTracks: () => [track] } as unknown as MediaStream;
    let recs = 0;
    class Fake { state = 'inactive'; mimeType = 'audio/webm'; ondataavailable: ((e: { data: Blob }) => void) | null = null; onstop: (() => void) | null = null; onerror = null;
      constructor() { recs += 1; }
      start() { this.state = 'recording'; } stop() { this.state = 'inactive'; this.ondataavailable?.({ data: new Blob(['sound']) }); queueMicrotask(() => this.onstop?.()); } }
    const d: Deps = { open: async () => stream, make: () => new Fake() as unknown as MediaRecorder, mime: () => 'audio/webm', now: () => now, meter: () => ({ read: () => 0.5, stop: () => { stopped.push('meter'); } }), ...over };
    const r = new Recorder((s) => states.push(s), d);
    return { r, states, stopped, track, tick: (ms: number) => { now += ms; }, count: () => recs, stream };
  }
  it('records once however often it is pressed, and gives the sound once', async () => {
    const x = rig();
    await Promise.all([x.r.start(), x.r.start()]); await x.r.start();
    expect(x.count()).toBe(1);
    x.tick(2000);
    const [a, b] = await Promise.all([x.r.stop(), x.r.stop()]);
    expect(a?.ms).toBe(2000); expect(b).toBeNull(); expect(x.r.state.at).toBe('idle'); expect(x.stopped).toContain('track');
  });
  it('gives nothing for a slip of the finger', async () => { const x = rig(); await x.r.start(); x.tick(200); expect(await x.r.stop()).toBeNull(); expect(x.r.state.at).toBe('idle'); });
  it('keeps what was said when the app goes to the background or a call takes the microphone', async () => {
    const x = rig(); await x.r.start(); x.tick(3000);
    expect(await x.r.stop('background')).toBeNull();
    expect(x.r.state).toMatchObject({ at: 'review', why: 'background', take: { ms: 3000 } });
    expect((await x.r.stop())?.ms).toBe(3000); expect(x.r.state.at).toBe('idle');
    const y = rig(); await y.r.start(); y.tick(3000); y.track.onended?.(); await new Promise((d) => setTimeout(d, 5));
    expect(y.r.state).toMatchObject({ at: 'review', why: 'mic' });
  });
  it('lets the microphone go when it opens after he gave up', async () => {
    let give: (s: MediaStream) => void = () => {}; const x = rig(); const y = rig({ open: () => new Promise((d) => { give = d; }) });
    const p = y.r.start(); y.r.cancel(); give(x.stream); await p;
    expect(x.stopped).toContain('track'); expect(y.r.state.at).toBe('idle'); expect(y.count()).toBe(0);
  });
  it('says why it could not start, and can be tried again', async () => {
    let no = true; const x = rig(); const y = rig({ open: () => (no ? Promise.reject(Object.assign(new Error(), { name: 'NotAllowedError' })) : Promise.resolve(x.stream)) });
    await y.r.start(); expect(y.r.state).toMatchObject({ at: 'problem', retry: true });
    no = false; await y.r.start(); expect(y.r.state.at).toBe('recording'); y.r.cancel(); expect(y.r.state.at).toBe('idle');
  });
  it('stops at the limit and lets him decide', async () => {
    vi.useFakeTimers(); const x = rig(); await x.r.start(); x.tick(180_000); await vi.advanceTimersByTimeAsync(180_000);
    expect(x.r.state).toMatchObject({ at: 'review', why: 'limit' }); vi.useRealTimers();
  });
});

describe('another try', () => {
  it('keeps the time he said it, however often it is tried', () => {
    const first = retryFields(note(), new Date('2026-11-03T00:00:00.000Z'));
    expect(first).toEqual({ status: 'new', error: '', ts: '2026-11-03T00:00:00.000Z', spokenAt: '2026-11-02T03:00:00.000Z' });
    expect(retryFields(note(first), new Date('2026-11-04T00:00:00.000Z')).spokenAt).toBe('2026-11-02T03:00:00.000Z');
  });
});
