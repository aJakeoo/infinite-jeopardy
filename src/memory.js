// What a saved room remembers: its code, the answers it has already asked, and the running leaderboard.
import { coreAnswer } from './boards.js';

export const MAX_ROOMS = 8;                             // saved rooms across the whole site
export const SAVED_TTL_MS = 30 * 24 * 3600 * 1000;      // a saved room goes after this long with no games
export const TEMP_TTL_MS = 12 * 3600 * 1000;            // a room that never asked a clue
export const HISTORY_MAX = 5000;                        // keeps the stored list well under the Durable Object value limit

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';             // no I or O, so they can't be read as 1 or 0
const DIGITS = '123456789';
export const ROOM_CODE_RE = /^[A-Z]{3}[A-Z1-9]$/;       // new codes are 3 letters and a number, like JWH1

export function roomCode(bytes = crypto.getRandomValues(new Uint8Array(4))) {
  return LETTERS[bytes[0] % 24] + LETTERS[bytes[1] % 24] + LETTERS[bytes[2] % 24] + DIGITS[bytes[3] % 9];
}

// "What is The Nile?" and "nile" are the same answer.
export function answerKey(response) {
  return coreAnswer(response).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim()
    .replace(/^(the|a|an) /, '').replace(/(?<=[a-z]{3})s$/, '');
}
const isWho = (response) => /^who\s/i.test(String(response).trim());

export function answerIndex(history = []) {
  const keys = new Set(), people = [];
  for (const h of history) {
    const k = answerKey(h.a);
    if (!k) continue;
    keys.add(k);
    if (isWho(h.a)) people.push(k);
  }
  return { keys, people, size: keys.size };
}

// People are often asked by surname one time and full name the next: "Lincoln" and "Abraham Lincoln" match.
export function alreadyAsked(index, response) {
  const k = answerKey(response);
  if (!k) return false;
  if (index.keys.has(k)) return true;
  return isWho(response) && index.people.some((p) => p.endsWith(` ${k}`) || k.endsWith(` ${p}`));
}

// The clue on screen right now, once its text has been shown (not while a Daily Double wager is pending).
export function shownClue(s) {
  const out = [];
  const cur = s.current;
  if (cur && s.board && s.phase !== 'dd-wager') {
    const cl = s.board.categories[cur.c].clues[cur.r];
    out.push({ q: cl.clue, a: cl.response });
  }
  if (s.final && s.board && s.board.final && !s.final.skipped && ['final-clue', 'final-judge', 'over'].includes(s.phase)) {
    out.push({ q: s.board.final.clue, a: s.board.final.response });
  }
  return out;
}

// How many of a board's clues this room has already asked.
export function repeatsOnBoard(index, board) {
  const all = board.categories.flatMap((c) => c.clues.map((x) => x.response));
  if (board.final) all.push(board.final.response);
  return all.filter((r) => alreadyAsked(index, r)).length;
}
