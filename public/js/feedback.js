// The optional rating under the final scores: five stars, then one question at a time (skip or close any time).
// Every tap is saved, so half-finished feedback still counts. One node per match, moved back in after re-renders.
import { put, esc, storage } from './net.js';
import { followUps, COMMENT_MAX } from './questions.js';
import { bandFor } from './tuning.js';

const store = storage();
const KEY = 'ij-fb';
let node = null, st = null, ctx = null;

const load = (gameId) => {
  try { const v = JSON.parse(store.get(KEY) || 'null'); if (v && v.gameId === gameId) return v; } catch {}
  return { gameId, stars: 0, answers: {}, step: 0, open: false };
};
const questions = () => followUps({ level: st.answers.level, categories: ctx.categories, band: ctx.band });

// slot: where it goes. state: the room state at game over. send(msg): resolves to { ok }.
export function mountFeedback(slot, state, send) {
  if (!slot || !state.gameId || !state.board) return;
  if (!node) {
    node = document.createElement('section');
    node.className = 'fb';
    node.setAttribute('aria-label', 'Rate this game');
    node.addEventListener('click', onClick);
    node.addEventListener('input', (e) => { if (e.target.matches('textarea')) st.answers.comment = e.target.value; });
  }
  if (!st || st.gameId !== state.gameId) { st = load(state.gameId); node._html = null; }
  ctx = { send, categories: state.board.categories.map((c) => c.name), band: bandFor(state.board.age || '') };
  if (node.parentNode !== slot) {
    const focused = node.contains(document.activeElement) ? document.activeElement : null;
    slot.appendChild(node);
    if (focused) focused.focus();
  }
  draw();
}

function draw(error) {
  const stars = [1, 2, 3, 4, 5].map((n) => `<button type="button" class="fb-star${n <= st.stars ? ' on' : ''}" data-fb-star="${n}" aria-label="${n} star${n > 1 ? 's' : ''}" aria-pressed="${n === st.stars}">★</button>`).join('');
  let card = '';
  if (st.stars && st.open) {
    const list = questions(), q = list[st.step];
    if (!q) card = `<div class="fb-card card"><h3>Thanks!</h3><p>That helps tune the next boards.</p><button type="button" class="btn line" data-fb="close">Done</button></div>`;
    else {
      const picked = st.answers[q.id];
      const body = q.text
        ? `<textarea maxlength="${COMMENT_MAX}" rows="3" aria-label="${esc(q.title)}" placeholder="Anything you like. Please leave names out.">${esc(picked || '')}</textarea>`
        : `<div class="fb-opts">${q.options.map(([id, label]) => `<button type="button" data-fb-pick="${esc(id)}" aria-pressed="${q.multi ? (picked || []).includes(id) : picked === id}">${esc(label)}</button>`).join('')}</div>`;
      card = `<div class="fb-card card"><button type="button" class="fb-x" data-fb="close" aria-label="Close">&times;</button>
        <p class="fb-step">${st.step + 1} of ${list.length} &middot; optional</p><h3>${esc(q.title)}</h3>${body}
        <div class="fb-row"><button type="button" class="btn line" data-fb="skip">Skip</button>${q.multi || q.text ? `<button type="button" class="btn primary" data-fb="next">${q.text ? 'Send' : 'Next'}</button>` : ''}</div></div>`;
    }
  }
  put(node, `<p class="fb-q">How well was the difficulty tuned? <small>Optional</small></p><div class="fb-stars">${stars}</div>
    ${error ? `<p class="fb-err" role="alert">${esc(error)}</p>` : ''}${card}`);
}

async function save() {
  store.set(KEY, JSON.stringify(st));
  const r = await ctx.send({ t: 'feedback', gameId: st.gameId, stars: st.stars, answers: st.answers });
  if (r && !r.ok) draw('That didn’t save. Tap a star to try again.');
}

function onClick(e) {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.fbStar) {
    st.stars = Number(b.dataset.fbStar);
    st.open = true;
    if (st.step >= questions().length) st.step = 0;
  } else {
    const q = questions()[st.step];
    if (b.dataset.fbPick !== undefined) {
      const id = b.dataset.fbPick;
      if (q.multi) {
        const had = st.answers[q.id] || [];
        // "No problems" and a problem can't both be true.
        st.answers[q.id] = had.includes(id) ? had.filter((x) => x !== id) : id === 'none' ? ['none'] : [...had.filter((x) => x !== 'none'), id];
      } else { st.answers[q.id] = id; st.step += 1; }
    } else if (b.dataset.fb === 'next') st.step += 1;
    else if (b.dataset.fb === 'skip') { delete st.answers[q.id]; st.step += 1; }
    else if (b.dataset.fb === 'close') st.open = false;
    else return;
  }
  draw();
  // On a phone the card opens under a long score list, so bring it into view.
  if (node.parentNode.id === 'stagep') node.scrollIntoView({ block: 'end' });
  save();
}
