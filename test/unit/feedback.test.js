import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import * as G from '../../src/game.js';
import { buildRecord, Feedback } from '../../src/feedback.js';
import { demoBoard } from '../../src/boards.js';

function finished(age = 'adults') {
  const s = G.newRoom('ABC2', 1000);
  G.join(s, 'player-one-1', 'Secretname', null, 1000);
  G.setBoard(s, { ...demoBoard('space', '6x5'), age, band: undefined }, 2000, () => 0.99);
  G.pick(s, 0, 0, 3000);
  G.reveal(s, 3001);
  G.continueGame(s, 3002);
  s.phase = 'over';
  return s;
}
const player = { role: 'player', pid: 'player-one-1' };

test('a record carries how clues played, only accepted answers, and nothing naming a player', async () => {
  const s = finished();
  const cat = s.board.categories[0].name;
  const rec = await buildRecord(s, player, { stars: 4, answers: { level: 'bit-hard', hard: [cat, 'Made up'], problems: ['wrong', 'x'], comment: 'more maps' } }, 5000);
  assert.equal(rec.level, 'bit-hard');
  assert.deepEqual(rec.tooHard, [cat]);
  assert.deepEqual(rec.problems, ['wrong']);
  assert.equal(rec.comment, 'more maps');
  assert.equal(rec.clues[0].result, 'skipped');
  assert.equal(rec.clues[1].result, 'not played');
  assert.doesNotMatch(JSON.stringify(rec), /Secretname|player-one|ABC2/);
  const again = await buildRecord(s, player, { stars: 2 }, 6000);
  assert.equal(again.id, rec.id);
});

test('no stars, no record; no typed comments from under-13 boards', async () => {
  assert.equal(await buildRecord(finished(), player, { stars: 0 }, 1), null);
  assert.equal((await buildRecord(finished('7-9'), player, { stars: 5, answers: { comment: 'hi' } }, 1)).comment, '');
});

function fakeStorage() {
  const map = new Map();
  let alarm = null;
  return {
    map, get alarm() { return alarm; },
    async get(k) { return Array.isArray(k) ? new Map(k.filter((x) => map.has(x)).map((x) => [x, map.get(x)])) : map.get(k); },
    async put(k, v) { for (const [a, b] of typeof k === 'string' ? [[k, v]] : Object.entries(k)) map.set(a, b); },
    async delete(keys) { keys.forEach((k) => map.delete(k)); },
    async list({ prefix, limit }) { return new Map([...map].filter(([k]) => k.startsWith(prefix)).slice(0, limit)); },
    async getAlarm() { return alarm; },
    async setAlarm(t) { alarm = t; },
  };
}
const put = (fb, record) => fb.fetch(new Request('https://feedback/put', { method: 'POST', body: JSON.stringify(record) }));

test('ratings wait until the Sheet accepts them', async (t) => {
  const storage = fakeStorage(), env = {};
  const fb = new Feedback({ storage }, env);
  await put(fb, { id: 'a', stars: 3 });
  await fb.alarm();
  assert.ok(storage.map.has('r:a'), 'kept while not set up');
  env.FEEDBACK_URL = 'https://script.example/exec'; env.FEEDBACK_KEY = 'k';
  let answer = { ok: false };
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify(answer)));
  t.mock.method(console, 'warn', () => {});
  await fb.alarm();
  assert.ok(storage.map.has('r:a'), 'kept after a refusal');
  answer = { ok: true };
  await fb.alarm();
  assert.ok(!storage.map.has('r:a'));
  assert.equal(storage.map.get('count'), 0);
});

test('the Sheet script updates a repeat rating in place and defuses formulas', async () => {
  const sheets = {};
  const sheet = () => {
    const rows = [];
    return {
      rows, getLastRow: () => rows.length, appendRow: (r) => rows.push(r),
      getRange: (r, c, n, w) => ({
        getValues: () => rows.slice(r - 1, r - 1 + n).map((x) => x.slice(c - 1, c - 1 + w)),
        setValues: (v) => v.forEach((x, i) => { rows[r - 1 + i] = x; }),
      }),
    };
  };
  const ctx = vm.createContext({
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => 'k' }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: (n) => sheets[n], insertSheet: (n) => (sheets[n] = sheet()) }) },
    ContentService: { MimeType: {}, createTextOutput: (s) => ({ setMimeType: () => JSON.parse(s) }) },
  });
  vm.runInContext(fs.readFileSync(new URL('../../google/feedback-sheet.gs', import.meta.url), 'utf8'), ctx);
  const post = (key, records) => ctx.doPost({ postData: { contents: JSON.stringify({ key, records }) } });
  const rec = await buildRecord(finished(), player, { stars: 3, answers: { comment: '=IMPORTXML("x")' } }, 1);
  assert.equal(post('wrong', [rec]).ok, false);
  assert.equal(post('k', [rec]).ok, true);
  assert.equal(post('k', [{ ...rec, stars: 5 }]).ok, true);
  assert.equal(sheets.Responses.rows.length, 2);
  assert.equal(sheets.Responses.rows[1][4], 5);
  assert.equal(sheets.Responses.rows[1][10], '\'=IMPORTXML("x")');
  assert.equal(sheets.Clues.rows.length, 31);
});
