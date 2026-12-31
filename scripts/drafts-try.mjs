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
{ // edits that meet Nexo's
  const p = await start(390, 844, 'drafts-day');
  await row(p, 's6').click(); await shot(p, 'phone-replaced'); await p.getByRole('button', { name: 'Use Nexo’s text' }).click(); await p.waitForTimeout(500); await p.getByRole('button', { name: /Drop your edit/ }).click();
  check('the replaced text can be taken back', (await did(p)).includes('I will bring the poster') && await p.locator('.d-moved').count() === 0, await did(p));
  await row(p, 's1').click(); await p.getByRole('button', { name: 'More', exact: true }).click(); await p.getByRole('button', { name: 'Edit', exact: true }).click();
  await p.locator('#ed-s1').fill('My edit.'); await p.getByRole('button', { name: 'Save' }).click();
  check('the edit says what the box was filled with', (await did(p)).includes('["edit","s1","My edit.","Dear Mori-san'), await did(p));
  await p.evaluate(() => window.__refuse('s1')); await p.waitForTimeout(100);
  check('a refused edit is said and kept', (await p.locator('.d-unsent').innerText()).includes('Your edit was not saved'), ''); await shot(p, 'phone-refused');
  await p.getByRole('button', { name: 'Put it in the box' }).click(); check('and goes back in the box', await p.locator('#ed-s1').inputValue() === 'My edit.');
}
{ // the computer, two columns
  const p = await start(1440, 900, 'desk-two-drafts-day');
  const at = () => p.locator('.d-pane .draft-title').first().innerText();
  const t1 = await at(); check('the first one is open beside the list', await openId(p) !== '' && await p.locator('.desk-list .d-open').count() === 0, t1);
  await p.keyboard.press('j'); await p.waitForTimeout(80); const t2 = await at(); check('J opens the next', t2 !== t1, t2);
  await p.keyboard.press('k'); await p.waitForTimeout(80); check('K goes back up', await at() === t1, await at());
  await row(p, 's6').click(); await p.getByRole('button', { name: 'More', exact: true }).click(); await p.getByRole('button', { name: 'Ask Nexo to revise' }).click(); await p.keyboard.type('jk shorter');
  check('letters stay in the box', await p.locator('#rv-s6').inputValue() === 'jk shorter' && await openId(p) === 's6');
  await row(p, 's2').click(); await p.evaluate(() => window.__lands('s6', 'Newer.')); await row(p, 's6').click();
  check('the words are there after another and a new version', await p.locator('#rv-s6').inputValue() === 'jk shorter');
  await p.locator('#rv-s6').focus(); await p.evaluate(() => window.__lands('s5', 'Newest of all.')); await p.waitForTimeout(80);
  check('one that arrives does not take the place of the open one', await openId(p) === 's6' && await p.evaluate(() => document.activeElement.id) === 'rv-s6', await openId(p));
  await p.locator('.d-sentfold > summary').click(); await row(p, 't1').click(); check('a sent one can be read beside the list', (await p.locator('.d-pane').innerText()).includes('Sent ') && await openId(p) === '' );
  await p.goto('about:blank'); await p.goto(`${base}#/preview/desk-two-notes`); await p.waitForSelector('.nt-pane'); const n1 = await p.locator('.nt-pane .nt-full').innerText();
  await p.keyboard.press('j'); await p.waitForTimeout(80); check('J goes to the next note', await p.locator('.nt-pane .nt-full').innerText() !== n1);
  await p.setViewportSize({ width: 1100, height: 700 }); check('nothing sticks out at 1100', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
}
await b.close(); process.exit(bad ? 1 : 0);
