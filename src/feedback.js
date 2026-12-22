// Match feedback: turns a rating into a record, holds it, and sends it to a Google Sheet (google/feedback-sheet.gs).
// Records wait here until the Sheet confirms them, so nothing is lost if Drive is slow or not set up yet.
// No names, player ids, room codes or IP addresses are kept.
import { bandFor } from '../public/js/tuning.js';
import { LEVEL_OPTIONS, PROBLEM_OPTIONS, COMMENT_MAX, commentAllowed } from '../public/js/questions.js';

export const QUEUE_MAX = 5000;
const BATCH = 50;
const SEND_DELAY_MS = 90_000; // long enough for one person to finish the follow-ups
const RETRY_MS = 3600_000;

const pickOne = (v, options) => (options.some(([id]) => id === v) ? v : '');
const pickMany = (v, allowed) => (Array.isArray(v) ? allowed.filter((x) => v.includes(x)) : []);

// One row per screen per game: the id is a hash, so later answers update the same row without naming anyone.
async function rowId(gameId, who) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${gameId}|${who}`)));
  return Array.from(bytes.slice(0, 8), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function buildRecord(s, a, m, now) {
  const stars = Number(m.stars);
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) return null;
  const board = s.board, ans = m.answers && typeof m.answers === 'object' ? m.answers : {};
  const names = board.categories.map((c) => c.name);
  const band = board.band || bandFor(board.age || '');
  const comment = commentAllowed(band) ? String(ans.comment || '').replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, COMMENT_MAX) : '';
  const f = s.final;
  return {
    id: await rowId(s.gameId, a.role === 'player' ? a.pid : a.role),
    at: new Date(now).toISOString(),
    gameId: s.gameId,
    from: a.role,
    stars,
    level: pickOne(ans.level, LEVEL_OPTIONS),
    tooHard: pickMany(ans.hard, names),
    tooEasy: pickMany(ans.easy, names),
    fun: pickMany(ans.fun, names),
    problems: pickMany(ans.problems, PROBLEM_OPTIONS.map(([id]) => id)),
    comment,
    game: {
      boardCode: board.shareCode || '', title: board.title || '', topic: board.topic || '', age: board.age || '', band,
      difficulty: board.stats ? board.stats.level : '', styles: board.styles || [], demo: !!board.demo,
      size: `${board.categories.length}x${board.categories[0].clues.length}`, players: Object.keys(s.players).length,
      finalRight: f ? Object.values(f.judged).filter(Boolean).length : 0, finalPlayed: f ? f.eligible.length : 0,
    },
    clues: board.categories.flatMap((cat, c) => cat.clues.map((cl, r) => {
      const res = (s.results || {})[`${c}-${r}`];
      return { category: cat.name, value: (r + 1) * 200, clue: cl.clue, response: cl.response,
        result: res ? res.result || 'nobody' : 'not played', wrong: res ? res.wrong : 0, dd: !!cl.dd };
    })),
  };
}

export class Feedback {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; }

  async fetch(req) {
    const record = await req.json();
    const k = `r:${record.id}`;
    const [old, count = 0] = await Promise.all([this.ctx.storage.get(k), this.ctx.storage.get('count')]);
    if (!old && count >= QUEUE_MAX) return new Response('full', { status: 507 });
    await this.ctx.storage.put({ [k]: { ...record, rev: crypto.randomUUID() }, count: old ? count : count + 1 });
    const alarm = await this.ctx.storage.getAlarm();
    if (!alarm || alarm > Date.now() + SEND_DELAY_MS) await this.ctx.storage.setAlarm(Date.now() + SEND_DELAY_MS);
    return new Response('ok');
  }

  async alarm() {
    const { FEEDBACK_URL, FEEDBACK_KEY } = this.env;
    if (!FEEDBACK_URL || !FEEDBACK_KEY) return; // not set up yet: keep everything; the next rating checks again
    const batch = [...(await this.ctx.storage.list({ prefix: 'r:', limit: BATCH }))];
    if (!batch.length) return;
    let ok = false;
    try {
      const r = await fetch(FEEDBACK_URL, { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ key: FEEDBACK_KEY, records: batch.map(([, v]) => v) }) });
      ok = r.ok && (await r.json()).ok === true;
    } catch (e) { console.warn(`feedback send failed: ${e.message}`); }
    if (!ok) { console.warn('feedback not accepted by the Sheet; trying again in an hour'); return this.ctx.storage.setAlarm(Date.now() + RETRY_MS); }
    // An answer that changed while we were sending stays for the next round.
    const now = await this.ctx.storage.get(batch.map(([k]) => k));
    const done = batch.filter(([k, v]) => now.get(k)?.rev === v.rev).map(([k]) => k);
    const count = (await this.ctx.storage.get('count')) || 0;
    if (done.length) { await this.ctx.storage.delete(done); await this.ctx.storage.put('count', Math.max(0, count - done.length)); }
    if (count - done.length > 0) await this.ctx.storage.setAlarm(Date.now() + 5000);
  }
}
