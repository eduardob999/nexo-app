// Drives the chat with real taps: node scripts/chat-try.mjs http://127.0.0.1:5243/
import { chromium } from 'playwright-core';
const [base] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: process.env.HOME + '/.cache/ms-playwright/chromium-1148/chrome-linux/chrome', args: ['--no-sandbox', '--disable-gpu'] });
let bad = 0;
const check = (what, ok, saw) => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'BAD ', what, ok ? '' : JSON.stringify(saw)); };
const open = async (name, before) => {
  const c = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, permissions: ['clipboard-read', 'clipboard-write'] });
  const p = await c.newPage(); p.setDefaultTimeout(25000); p.on('pageerror', (e) => { bad++; console.log('ERROR', e.message); });
  if (before) await p.addInitScript(before);
  await p.goto(`${base}#/preview/${name}`); await p.waitForSelector('#chat-input'); await p.waitForFunction(() => window.__chat); await p.waitForTimeout(300);
  return p;
};
const sent = (p) => p.evaluate(() => window.__chat.sent);
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const slowPicture = () => { const o = window.createImageBitmap; window.createImageBitmap = async (...a) => { await new Promise((r) => setTimeout(r, 1200)); return o.apply(window, a); }; };

await Promise.all([
  (async () => {
    const p = await open('chat-live', slowPicture);
    await p.fill('#chat-input', 'What does this say?');
    await p.setInputFiles('.chat-attach input[type=file]', { name: 'photo.png', mimeType: 'image/png', buffer: png });
    await p.locator('.send').tap(); await p.waitForTimeout(2200);
    check('a photo goes with the message sent right after it', JSON.stringify(await sent(p)) === '[["What does this say?",["photo.jpg"]]]', await sent(p));
    check('and nothing is left for the next one', await p.locator('[aria-label="Attached files"] button').count() === 0 && await p.inputValue('#chat-input') === '', 0);
  })(),
  (async () => {
    const p = await open('chat-live', () => { const r = FileReader.prototype.readAsDataURL; FileReader.prototype.readAsDataURL = function (f) { setTimeout(() => r.call(this, f), 800); }; });
    await p.fill('#chat-input', 'Read this');
    await p.setInputFiles('.chat-attach input[type=file]', { name: 'big.bin', mimeType: 'application/octet-stream', buffer: Buffer.alloc(1_200_000, 7) });
    await p.locator('.send').tap(); await p.waitForTimeout(1500);
    check('a file that does not fit keeps the words in the box', await p.inputValue('#chat-input') === 'Read this' && (await sent(p)).length === 0 && await p.locator('[role=alert]').count() === 1, await sent(p));
  })(),
  (async () => {
    const p = await open('chat-live', () => { navigator.clipboard.read = async () => { await new Promise((r) => setTimeout(r, 900)); return []; }; navigator.clipboard.readText = async () => 'PASTED'; });
    await p.fill('#chat-input', 'See this'); await p.locator('button[aria-label=Paste]').tap();
    await p.locator('#chat-input').focus(); await p.keyboard.press('End'); await p.keyboard.type(' and more'); await p.waitForTimeout(1300);
    check('words typed while Paste reads stay', await p.inputValue('#chat-input') === 'See this and more\nPASTED', await p.inputValue('#chat-input'));
  })(),
  (async () => {
    const p = await open('chat-live-writing');
    const grow = (n) => p.evaluate((k) => window.__chat.set((l) => l.map((m) => (m.id === 'q' ? { ...m, note: `Step ${k}`, partial: `${m.partial}\nLine ${k} of the answer` } : m))), n);
    const end = () => p.evaluate(() => Math.round(document.documentElement.scrollHeight - scrollY - innerHeight));
    await grow(1); await p.waitForTimeout(250); check('at the end, the growing answer stays in view', Math.abs(await end()) < 3, await end());
    await p.evaluate(() => window.scrollBy(0, -500)); await p.waitForTimeout(250);
    const top = () => p.evaluate(() => Math.round(document.querySelector('.chat-list li').getBoundingClientRect().top));
    const was = await top(); for (const n of [2, 3, 4]) { await grow(n); await p.waitForTimeout(150); }
    check('scrolled up, nothing moves under his eyes', await top() === was, [was, await top()]);
    const live = await p.evaluate(() => [...document.querySelectorAll('[role=status],[aria-live]')].map((x) => x.textContent).join('|'));
    check('a screen reader hears what Nexo does, not the growing text', !live.includes('registration office') && live.includes('Step 4'), live);
    await p.evaluate(() => window.__chat.set((l) => [...l, { id: 'qr', by: 'nexo', to: 'q', ts: new Date().toISOString(), text: 'The finished answer.' }])); await p.waitForTimeout(250);
    check('the finished answer takes its place', await p.locator('.bubble.partial').count() === 0 && await p.locator('.bubble.typing').count() === 0 && await top() === was, [was, await top()]);
  })(),
  (async () => {
    const p = await open('chat-live-off'); check('70 seconds unread: the PC may be off', await p.locator('.chat-error', { hasText: 'PC may be off' }).count() === 1 && await p.locator('.bubble.typing').count() === 0, await p.locator('.chat-list').innerText());
    const q = await open('chat-live-stopped'); check('no beat for 6 minutes: the PC may be off', await q.locator('.chat-error', { hasText: 'PC may be off' }).count() === 1 && await q.locator('.bubble.typing').count() === 0, 0);
  })(),
]);
await b.close(); process.exit(bad ? 1 : 0);
