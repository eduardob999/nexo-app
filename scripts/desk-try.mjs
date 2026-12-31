// Drives the computer layout with real clicks and keys: node scripts/desk-try.mjs http://127.0.0.1:5243/ out.png
import { chromium } from 'playwright-core';
const [base, out] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: process.env.HOME + '/.cache/ms-playwright/chromium-1148/chrome-linux/chrome', args: ['--no-sandbox', '--disable-gpu'] });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } }); p.setDefaultTimeout(5000);
let bad = 0; p.on('pageerror', (e) => { bad++; console.log('ERROR', e.message); });
const rows = () => p.locator('.desk-list li[data-card]').count();
const at = () => p.evaluate(() => /^#\/card\/(.+)$/.exec(location.hash)?.[1] ?? null);
const check = (what, ok, saw) => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'BAD ', what, ok ? '' : JSON.stringify(saw)); };
const key = async (k) => { await p.keyboard.press(k); await p.waitForTimeout(120); };
await p.goto(`${base}#/preview/desk`); await p.waitForSelector('.desk-list li[data-card]');
await key('j'); const one = await at(); check('J opens the first card', one !== null && await p.locator('.desk-main .thread-title').count() === 1, one);
await key('j'); const two = await at(); check('J opens the next', two !== one, two);
await key('k'); check('K goes back up', await at() === one, await at());
await key('r'); await p.keyboard.type('jeck1'); check('R writes a reply, letters stay letters', await p.evaluate(() => document.activeElement.value) === 'jeck1' && await at() === one, await at());
await key('Escape'); check('Esc leaves the text box', await at() === one && await p.evaluate(() => document.activeElement === document.body), await at());
const n = await rows(); await key('e'); check('E closes it and opens the one below', await rows() < n && await at() === two, [n, await rows(), await at()]);
const last = p.locator('.desk-list li[data-card]').last(); const id = await last.getAttribute('data-card');
await last.locator('.row-main').click(); await p.waitForTimeout(120); check('a click opens the card, the row stays folded', await at() === id && await last.locator('.row-main').getAttribute('aria-expanded') !== 'true', await at());
await key('Escape'); check('Esc closes the card', await at() === null && await p.locator('.desk-empty').isVisible(), await at());
await key('?'); await p.waitForTimeout(300); check('? shows the keys', await p.locator('.keys').isVisible()); if (out) await p.screenshot({ path: out });
await key('Escape'); await p.waitForTimeout(400); check('Esc closes them', await p.locator('.keys').count() === 0);
await p.setViewportSize({ width: 1100, height: 700 }); await key('j'); check('nothing sticks out at 1100', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); if (out) await p.screenshot({ path: out.replace('.png', '-1100.png') });

// One column: the card takes the place of the list.
await p.setViewportSize({ width: 1440, height: 900 }); await p.goto('about:blank'); await p.goto(`${base}#/preview/desk-one`);
const li = '.desk-main li[data-card]'; await p.waitForSelector(li);
check('one column: no second list', await p.locator('.desk-list').count() === 0);
await p.locator(li).nth(1).locator('.row-main').click(); await p.waitForTimeout(200); const c1 = await at();
check('a click opens the card on its own', c1 !== null && await p.locator('.desk-main .thread-title').count() === 1 && await p.locator(li).count() === 0, c1);
await key('j'); const c2 = await at(); check('J opens the next one', c2 !== c1 && c2 !== null, c2); await key('k'); check('K goes back up', await at() === c1, await at());
await key('ArrowDown'); check('the arrows only scroll', await at() === c1, await at());
await key('e'); await p.waitForTimeout(200); check('E closes it and opens the one below', await at() === c2, [c1, c2, await at()]); if (out) await p.screenshot({ path: out.replace('.png', '-one.png') });
await key('Escape'); await p.waitForTimeout(500); check('Esc goes back to the list', await p.locator(li).count() > 0 && await at() === null, await at());
await p.locator('.side-two').click(); await p.waitForTimeout(200); check('the switch puts the list beside it', await p.locator('.desk-list').count() === 1); if (out) await p.screenshot({ path: out.replace('.png', '-two.png') });
await b.close(); process.exit(bad ? 1 : 0);
