// The end-of-match rating on TV, player phones and the host phone. Usage: node test/e2e/feedback.mjs [baseUrl]
// Needs `npm run dev`. To also watch the hand-off to the Sheet, see SETUP.md.
import { chromium } from 'playwright-core';
import fs from 'node:fs';

const BASE = process.argv[2] || 'http://127.0.0.1:8787';
const OUT = 'test/e2e/out';
fs.mkdirSync(OUT, { recursive: true });
let failed = 0;
const ok = (name, cond) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}`); if (!cond) failed++; };
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };

// CHROME_PATH or CHROME_CHANNEL pick a browser other than Playwright's own.
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : process.env.CHROME_CHANNEL ? { channel: process.env.CHROME_CHANNEL } : { channel: 'chrome' });
const errors = [];
const page = async (opts) => {
  const p = await (await browser.newContext(opts)).newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  return p;
};
const tv = await page({ viewport: { width: 1920, height: 1080 } });
await tv.goto(BASE + '/');
await tv.click('#start');
await tv.waitForSelector('#s-setup.on');
const creds = await tv.evaluate(() => JSON.parse(localStorage.getItem('ij-tv')));
const phones = [];
for (const name of ['Ana', 'Ben', 'Cleo', 'Dev', 'Eli', 'Fay', 'Gus', 'Hana']) {
  const p = await page(PHONE);
  await p.goto(`${BASE}/play?room=${creds.code}`);
  await p.fill('#name', name);
  await p.click('#join-btn');
  await p.waitForSelector('#v-game:not([hidden])');
  phones.push(p);
}
const host = await page(PHONE);
await host.goto(`${BASE}/play?room=${creds.code}&role=host&key=${encodeURIComponent(creds.hostKey)}`);
await tv.fill('#topic', 'space');
await tv.click('#make');
await tv.waitForSelector('#s-board.on');
ok('no rating before the match ends', await tv.locator('.fb').count() === 0);
// Nobody has money, so skipping to Final Jeopardy ends the match.
await tv.click('#burger', { force: true });
await tv.waitForTimeout(400);
await tv.click('#mi-final');
await tv.waitForSelector('#s-over.on .fb');
await tv.waitForTimeout(900);
await tv.screenshot({ path: `${OUT}/fb-tv-stars.png` });

const overlaps = await tv.evaluate(() => {
  const a = document.querySelector('.over .podium').getBoundingClientRect(), b = document.querySelector('.over .after').getBoundingClientRect();
  return a.bottom > b.top;
});
ok('TV: the rating does not cover an 8-player leaderboard', !overlaps);

const ana = phones[0];
await ana.locator('[data-fb-star="4"]').click();
ok('phone: follow-up appears after the stars', await ana.locator('.fb-card h3').innerText() === 'Was it too easy or too hard?');
await ana.screenshot({ path: `${OUT}/fb-phone-q1.png` });
await ana.click('[data-fb-pick="bit-hard"]');
await ana.locator('[data-fb-pick]').first().click();
await ana.screenshot({ path: `${OUT}/fb-phone-q2.png` });
for (let i = 0; i < 6 && await ana.locator('[data-fb="skip"]').count(); i++) {
  if (await ana.locator('.fb-card textarea').count()) { await ana.fill('.fb-card textarea', 'more maps'); await ana.click('[data-fb="next"]'); }
  else await ana.click('[data-fb="skip"]');
}
ok('phone: ends with thanks', await ana.locator('.fb-card h3').innerText() === 'Thanks!');
ok('phone: no error shown', await ana.locator('.fb-err').count() === 0);
await ana.reload();
await ana.waitForSelector('.fb-star.on');
ok('phone: rating survives a reload', await ana.locator('.fb-star.on').count() === 4);

await tv.locator('.fb [data-fb-star="5"]').click();
await tv.waitForTimeout(400);
await tv.screenshot({ path: `${OUT}/fb-tv-q1.png` });
await tv.click('.fb [data-fb="close"]');
ok('TV: follow-ups can be closed', await tv.locator('.fb-card').count() === 0);
await host.waitForSelector('.fb');
await host.locator('[data-fb-star="2"]').click();
await host.locator('.fb').scrollIntoViewIfNeeded();
await host.screenshot({ path: `${OUT}/fb-host.png` });
ok('host: no error shown', await host.locator('.fb-err').count() === 0);
ok('no page errors', errors.length === 0);
if (errors.length) console.log(errors);
await browser.close();
process.exit(failed ? 1 : 0);
