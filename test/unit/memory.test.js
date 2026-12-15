import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../../src/game.js';
import * as M from '../../src/memory.js';
import { demoBoard, validateBoard, userPrompt, generateBoard } from '../../src/boards.js';

test('room codes are three letters and a number, without I, O or 0', () => {
  for (let i = 0; i < 300; i++) assert.match(M.roomCode(), /^[A-HJ-NP-Z]{3}[1-9]$/);
  assert.ok(M.ROOM_CODE_RE.test('JWH1'));
});

test('the same answer is caught however it is worded', () => {
  const idx = M.answerIndex([{ a: 'Who is Abraham Lincoln?' }, { a: 'What is the Nile?' }, { a: 'What are tides?' }]);
  for (const a of ['Who is Lincoln?', 'What is Nile?', 'What is The Nile River?'.replace(' River', ''), 'What is a tide?']) assert.ok(M.alreadyAsked(idx, a), a);
  for (const a of ['Who is John Adams?', 'What is the Amazon?']) assert.ok(!M.alreadyAsked(idx, a), a);
});

test('a board that repeats a room answer is rejected, and the clue is marked for rewrite', () => {
  const b = demoBoard('ocean', '6x5');
  const v = validateBoard(b, '6x5', 200, null, M.answerIndex([{ a: 'What is an octopus?' }]));
  assert.equal(v.board, null);
  assert.equal(v.fixable.length, 1);
  assert.match(v.hard[0], /already had/);
});

test('the prompt lists what the room has had', () => {
  assert.match(userPrompt({ topic: 'x', age: '', size: '6x5', history: [{ a: 'What is the Nile?' }] }), /Never use any of these[\s\S]*Nile/);
  assert.doesNotMatch(userPrompt({ topic: 'x', age: '', size: '6x5' }), /Never use any of these/);
});

test('a clue is remembered once shown, not while the Daily Double wager is pending', () => {
  const s = G.newRoom('JWH1', 0);
  G.join(s, 'pidaaaaaaaa', 'Ana', null, 0);
  G.setBoard(s, demoBoard('ocean', '6x5'), 0);
  for (const c of s.board.categories) for (const cl of c.clues) cl.dd = false;
  s.board.categories[0].clues[0].dd = true;
  G.pick(s, 0, 0, 0);
  assert.deepEqual(M.shownClue(s), []);
  G.wager(s, 'pidaaaaaaaa', 100, 0);
  assert.equal(M.shownClue(s).length, 1);
});

test('leaderboard adds up finished games once, only when switched on', () => {
  const s = G.newRoom('JWH1', 0);
  G.join(s, 'pidaaaaaaaa', 'Ana', null, 0);
  s.phase = 'over'; s.players.pidaaaaaaaa.score = 600;
  assert.equal(G.recordResults(s), false);
  s.settings.leaderboard = true;
  assert.equal(G.recordResults(s), true);
  assert.equal(G.recordResults(s), false);
  G.setBoard(s, demoBoard('ocean', '6x5'), 0);
  s.phase = 'over'; s.players.pidaaaaaaaa.score = 400;
  G.recordResults(s);
  assert.deepEqual(G.view(s, 'tv').totals, [{ name: 'Ana', score: 1000, wins: 2, games: 2 }]);
});

test('a player on a new phone takes back their score by name', () => {
  const s = G.newRoom('JWH1', 0);
  G.join(s, 'oldphone000', 'Ana', null, 0);
  s.players.oldphone000.score = 800; s.control = 'oldphone000';
  G.setConnected(s, 'oldphone000', false, 1);
  G.join(s, 'newphone000', 'ana', null, 2);
  assert.deepEqual(Object.keys(s.players), ['newphone000']);
  assert.equal(s.players.newphone000.score, 800);
  assert.equal(s.control, 'newphone000');
});

test('the AI is asked again until a repeated answer is replaced', async () => {
  const made = demoBoard('ocean', '6x5');
  const prompts = [];
  const reply = (o) => ({ stop_reason: 'end_turn', parsed_output: o });
  const client = { messages: { parse: async (p) => {
    const text = p.messages[0].content;
    prompts.push(text);
    if (!/Replace these clues/.test(text)) return reply({ ...made, title: 'Ocean' });
    // the first rewrite repeats the answer again, the second one is new
    const response = prompts.length === 2 ? 'What is an octopus?' : 'What is a squid?';
    return reply({ fixes: [{ id: 0, clue: 'This ten-limbed sea animal has a giant cousin.', response }] });
  } } };
  const board = await generateBoard({ ANTHROPIC_API_KEY: 'x' }, { topic: 'ocean', size: '6x5', history: [{ a: 'What is an octopus?' }] }, { client });
  const answers = board.categories.flatMap((c) => c.clues.map((x) => x.response));
  assert.ok(!answers.some((a) => /octopus/i.test(a)));
  assert.ok(answers.some((a) => /squid/i.test(a)));
  assert.equal(prompts.length, 3);
});
