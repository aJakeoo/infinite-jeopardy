// Saved rooms: play a clue, put everything away, resume from a phone (host) and a fresh TV (QR),
// keep the scores, show the leaderboard switch, cap at 8 rooms, and delete a room.
// Usage: node test/e2e/resume.mjs [baseUrl]   (needs `npm run dev` running)
import { chromium } from 'playwright-core';
import fs from 'node:fs';

const BASE = process.argv[2] || 'http://127.0.0.1:8787';
const results = [], errors = [];
const ok = (name, cond, detail = '') => { results.push(!!cond); console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail && !cond ? `  (${detail})` : ''}`); };
fs.mkdirSync('test/e2e/out', { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const TV = { viewport: { width: 1600, height: 900 } };
const page = async (opts) => { const p = await (await browser.newContext(opts)).newPage(); p.on('pageerror', (e) => errors.push(e.message)); return p; };
const api = async (path, method = 'GET') => (await fetch(BASE + path, { method })).json();
const join = async (code, name) => {
  const p = await page(PHONE);
  await p.goto(`${BASE}/play?room=${code}`);
  await p.fill('#name', name); await p.click('#join-btn');
  await p.waitForSelector('#v-game:not([hidden])');
  return p;
};
// Starts a room, plays one clue (Ana gets it) and returns to the board.
async function playOne(leaderboard) {
  const tv = await page(TV);
  await tv.goto(BASE + '/'); await tv.click('#start'); await tv.waitForSelector('#s-setup.on');
  const creds = await tv.evaluate(() => JSON.parse(localStorage.getItem('ij-tv')));
  const ana = await join(creds.code, 'Ana');
  if (leaderboard) await tv.check('#board-toggle', { force: true });
  await tv.fill('#topic', 'ocean'); await tv.click('#make'); await tv.waitForSelector('#s-board.on', { timeout: 20000 });
  await tv.locator('#grid .tile').first().click();
  await tv.waitForSelector('#s-clue.on, #s-dd.on').catch(async (e) => { await tv.screenshot({ path: 'test/e2e/out/resume-fail.png' }); console.log('STUCK', await tv.evaluate(() => [document.querySelector('.screen.on')?.id, document.getElementById('toasts').innerText, document.getElementById('net').hidden, document.getElementById('net').textContent].join(' / '))); throw e; });
  if (await tv.locator('#s-dd.on').count()) { await tv.fill('#dd-amt', '200'); await tv.click('#dd-form button'); }
  else { await ana.waitForSelector('#pad.live', { timeout: 12000 }); await ana.locator('#pad').dispatchEvent('pointerdown'); }
  await tv.waitForSelector('[data-correct="1"]'); await tv.click('[data-correct="1"]');
  await tv.click('[data-act="continue"]'); await tv.waitForSelector('#s-board.on');
  return { tv, ana, creds };
}

const before = (await api('/api/rooms')).rooms.length;
ok('the test starts with free saved-room slots', before < 7, `${before} saved; wipe .wrangler/state`);
const { tv, ana, creds } = await playOne(true);
const { code } = creds;
ok('a room is saved once a clue is played', (await api('/api/rooms')).rooms.some((r) => r.code === code));
const score = await tv.locator('#scores .score b').first().innerText();
await tv.context().close(); await ana.context().close(); // everyone puts their devices away

const host = await page(PHONE);
await host.goto(BASE + '/play');
await host.click('#resume-game');
await host.waitForSelector(`[data-room="${code}"]`);
await host.waitForTimeout(1200); await host.screenshot({ path: 'test/e2e/out/resume-1-phone-list.png' });
await host.click(`[data-room="${code}"]`);
await host.waitForSelector('.hboard', { timeout: 8000 });
ok('whoever resumes on a phone is the host, on the board where they left off', /role=host/.test(host.url()) && await host.locator('.hboard button.used').count() === 1);
ok('the host is told to open the room on the TV', /No screen yet/.test(await host.locator('#stagep').innerText()));
await host.waitForTimeout(1200); await host.screenshot({ path: 'test/e2e/out/resume-2-host.png' });

const tv2 = await page(TV);
await tv2.goto(BASE + '/');
await tv2.click('#resume-game');
await tv2.waitForSelector(`[data-room="${code}"]`);
await tv2.waitForTimeout(1200); await tv2.screenshot({ path: 'test/e2e/out/resume-3-tv-list.png' });
await tv2.click(`[data-room="${code}"]`);
await tv2.click('[data-resume="screen"]');
await tv2.waitForSelector('#overlay:not([hidden]) .qr svg', { timeout: 8000 });
ok('the TV shows the QR code for the resumed room', (await tv2.locator('.ov-code b').innerText()) === code);
await tv2.waitForTimeout(1200); await tv2.screenshot({ path: 'test/e2e/out/resume-4-tv-qr.png' });
await tv2.click('#ov [data-close]');
ok('the board is as it was left', await tv2.locator('#grid .tile.used').count() === 1);
await host.waitForFunction(() => !/No screen yet/.test(document.getElementById('stagep').innerText), null, { timeout: 8000 }).catch(() => {});
ok('the host hint goes once the TV is there', !/No screen yet/.test(await host.locator('#stagep').innerText()));

const ana2 = await join(code, 'Ana'); // a different phone, same name
await tv2.waitForTimeout(500);
ok('a returning player keeps their score, with no second "Ana"', await tv2.locator('#scores .score').count() === 1 && (await tv2.locator('#scores .score b').first().innerText()) === score);

const listed = async () => (await api('/api/rooms')).rooms.some((r) => r.code === code);
const privacy = async (label) => { await host.click('#menu-btn'); await host.click('[data-m="privacy"]:has-text("' + label + '")'); await host.waitForTimeout(600); };
ok('a game is public by default', await listed());
await privacy('make private');
ok('a private game is left off the list', !(await listed()));
ok('a private game still opens by its code', (await api(`/api/rooms/${code}/screen`, 'POST')).ok === true);
await privacy('make public');
ok('making it public lists it again', await listed());

const other = await api(`/api/rooms/${code}/host`, 'POST');
ok('a second resume while hosting does not take over', other.busy === true && !other.hostKey);
ok('an unknown code is refused', (await api('/api/rooms/ZZZ9/screen', 'POST')).ok === false);

await host.click('[data-h="start-final"]');
await host.click('[data-h="show-final"]');
await host.click('[data-h="stop-final"]');
await host.click('[data-h="fjudge1"]');
await tv2.waitForSelector('#s-over.on');
ok('the all-time leaderboard shows after a game', /All-time/i.test(await tv2.locator('#over').innerText()));
await tv2.waitForTimeout(1200); await tv2.screenshot({ path: 'test/e2e/out/resume-5-leaderboard.png' });

await host.click('[data-h="new-game"]'); await host.waitForSelector('#hs-private');
ok('the host setup screen shows the Public / Private toggle on Public', await host.locator('#hs-private [data-private="0"][aria-pressed="true"]').count() === 1);
await host.click('#hs-private [data-private="1"]'); await host.waitForTimeout(700);
ok('the toggle makes the game private', !(await listed()) && await host.locator('#hs-private [data-private="1"][aria-pressed="true"]').count() === 1);
await host.locator('#hs-private').scrollIntoViewIfNeeded(); await host.screenshot({ path: 'test/e2e/out/resume-6-private.png' });
await host.click('#hs-private [data-private="0"]'); await host.waitForTimeout(700);

// Fill the other slots: there are never more than 8, and a ninth room still plays.
const extras = [];
for (let i = (await api('/api/rooms')).rooms.length; i < 9; i++) extras.push(await playOne(false));
const full = await api('/api/rooms');
ok('no more than 8 rooms are saved', full.rooms.length === 8, String(full.rooms.length));
ok('the ninth room still plays', await extras.at(-1).tv.locator('#grid .tile.used').count() === 1);

await host.click('#menu-btn'); await host.click('[data-m="delete-ask"]'); await host.click('[data-m="delete-room"]');
await tv2.waitForSelector('#s-home.on', { timeout: 8000 }).catch(() => {});
ok('deleting sends every screen home', await tv2.locator('#s-home.on').count() === 1 && /deleted/.test(await host.locator('#join-err').innerText()));
ok('the deleted code leaves the list', !(await api('/api/rooms')).rooms.some((r) => r.code === code));

// Tidy up so the next run starts with free slots.
for (const x of extras.slice(0, -1)) {
  await x.tv.click('#burger', { force: true }); await x.tv.waitForTimeout(300);
  await x.tv.click('#mi-delete'); await x.tv.click('#delete-room');
  await x.tv.waitForSelector('#s-home.on');
}
ok('no page errors', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(`\n${results.filter(Boolean).length}/${results.length} resume checks passed`);
process.exit(results.every(Boolean) ? 0 : 1);
