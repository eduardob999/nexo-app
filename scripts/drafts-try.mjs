// Uses the Drafts screen with real presses and typing: node scripts/drafts-try.mjs http://127.0.0.1:5461/ [folder for pictures]
import { chromium } from 'playwright-core';
const [base, out] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: process.env.HOME + '/.cache/ms-playwright/chromium-1148/chrome-linux/chrome', args: ['--no-sandbox', '--disable-gpu'] });
let bad = 0;
const check = (what, ok, saw) => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'BAD ', what, ok ? '' : JSON.stringify(saw)); };
const start = async (w, h, route, scheme = 'light') => {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, hasTouch: w < 800 });
  const p = await ctx.newPage(); p.setDefaultTimeout(5000);
  p.on('pageerror', (e) => { bad++; console.log('ERROR', e.message); }); p.on('console', (m) => { if (m.type() === 'error') { bad++; console.log('CONSOLE', m.text()); } });
  await p.goto(`${base}#/preview/${route}`); await p.waitForSelector('[data-pick]');
  return p;
};
const row = (p, id) => p.locator(`[data-pick="${id}"]`);
const openId = (p) => p.evaluate(() => [...document.querySelectorAll('.d-row[aria-expanded="true"], .d-row[aria-current="true"]')].map((x) => x.dataset.pick).join());
const shot = async (p, name) => { if (out) await p.screenshot({ path: `${out}/${name}.png` }); };
const did = (p) => p.evaluate(() => JSON.stringify(window.__did ?? []));

{ // the phone
  const p = await start(390, 844, 'drafts-day');
  check('nothing is open among several', await openId(p) === '', await openId(p));
  check('no sideways scroll', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await row(p, 's1').click(); check('a press opens it', await openId(p) === 's1');
  check('Send and Copy show, Discard does not', await p.getByRole('button', { name: 'Send', exact: true }).count() === 1 && await p.getByRole('button', { name: 'Copy', exact: true }).count() === 1 && await p.getByRole('button', { name: 'Discard' }).count() === 0);
  await shot(p, 'phone-open');
  await p.getByRole('button', { name: 'More', exact: true }).click(); await shot(p, 'phone-more');
  await p.getByRole('button', { name: 'Edit', exact: true }).click(); await p.keyboard.type('MINE ');
  const top = await row(p, 's7').evaluate((x) => { x.scrollIntoView({ block: 'end' }); return x.getBoundingClientRect().top; });
  await row(p, 's7').evaluate((x) => x.click()); await p.waitForTimeout(100);
  const now = await row(p, 's7').evaluate((x) => x.getBoundingClientRect().top);
  check('opening another closes the first', await openId(p) === 's7', await openId(p));
  check('the pressed row stays where it was', Math.abs(now - top) < 3, [top, now]);
  check('the first says it holds his words', (await row(p, 's1').innerText()).includes('You started writing here'));
  await p.evaluate(() => window.__lands('s1', 'A new text from Nexo.'));
  await row(p, 's1').click(); const v = await p.locator('#ed-s1').inputValue();
  check('his words are back, also after a new version came', v.includes('MINE '), v);
  check('and it says that a new text came', await p.locator('.d-moved').count() === 1); await shot(p, 'phone-moved');
  await p.goto('about:blank'); await p.goto(`${base}#/preview/drafts-day`); await row(p, 's1').click();
  check('his words are back after leaving', (await p.locator('#ed-s1').inputValue()).includes('MINE '));
  await p.getByRole('button', { name: 'Cancel' }).click();
  await row(p, 's3').click(); await p.locator('#ed-s3').fill('It is 1234'); await p.locator('#ed-s3').focus();
  await p.evaluate(() => window.__lands('s3', 'Written meanwhile.')); await p.waitForTimeout(100);
  check('an answer typed when the draft arrives stays on screen', await p.locator('.d-unsent').innerText().then((t) => t.includes('It is 1234')));
  await row(p, 's1').click(); await p.getByRole('button', { name: 'Send', exact: true }).click(); await p.waitForTimeout(600);
  await p.getByRole('button', { name: 'Tap again' }).click(); check('two presses send', (await did(p)).includes('["send","s1"]'), await did(p));
}
await b.close(); process.exit(bad ? 1 : 0);
