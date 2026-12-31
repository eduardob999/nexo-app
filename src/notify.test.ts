import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const scope = 'https://x.example/nexo-app/';
interface Win { url: string; uncontrolled?: boolean }

/** Runs the real worker file and taps a notification with these windows open. */
async function tap(wins: Win[], url = '#/card/abc'): Promise<string[]> {
  const on: Record<string, (e: unknown) => void> = {};
  const calls: string[] = [];
  const self = {
    registration: { scope }, location: { origin: 'https://x.example' }, addEventListener: (t: string, f: (e: unknown) => void) => { on[t] = f; },
    clients: {
      matchAll: async () => wins.map((w) => ({
        url: w.url, focus: async () => { calls.push(`focus ${w.url}`); },
        navigate: async (to: string) => { if (w.uncontrolled) throw new TypeError('not controlled'); calls.push(`navigate ${w.url} -> ${to}`); },
        postMessage: (m: unknown) => { calls.push(`tell ${w.url} ${JSON.stringify(m)}`); },
      })),
      openWindow: async (to: string) => { calls.push(`open ${to}`); },
    },
  };
  vm.runInNewContext(readFileSync('public/service-worker.js', 'utf8'), { self, URL, console, caches: {}, Response, Request, fetch });
  let work: Promise<unknown> = Promise.resolve();
  on.notificationclick?.({ notification: { close() {}, data: { url } }, waitUntil: (p: Promise<unknown>) => { work = p; } });
  await work;
  return calls;
}

describe('a tap on a notification', () => {
  it('leaves Fude alone when Nexo is open too', async () => {
    expect(await tap([{ url: `${scope}fude.html#/homework/r1` }, { url: `${scope}#/` }])).toEqual([`focus ${scope}#/`, `navigate ${scope}#/ -> ${scope}#/card/abc`]);
  });
  it('opens a window of its own beside Fude or the quick chat', async () => {
    expect(await tap([{ url: `${scope}?quick=1#/chat` }, { url: `${scope}fude.html` }])).toEqual([`open ${scope}#/card/abc`]);
  });
  it('still shows the card in a window the worker does not control', async () => {
    expect(await tap([{ url: `${scope}index.html#/`, uncontrolled: true }])).toEqual([`focus ${scope}index.html#/`, `tell ${scope}index.html#/ {"type":"OPEN","hash":"#/card/abc"}`]);
  });
});
