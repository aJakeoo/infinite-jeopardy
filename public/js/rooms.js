// "Resume the game": the list of saved rooms, shared by the TV and phone screens.
import { esc } from './net.js';

export const CODE_RE = /^[A-Z]{3}[A-Z1-9]$/;
export const cleanCode = (v) => String(v || '').toUpperCase().replace(/[^A-Z1-9]/g, '').slice(0, 4);

export async function fetchRooms() {
  const r = await fetch('/api/rooms', { cache: 'no-store' });
  const j = await r.json();
  if (!j.ok) throw new Error(j.err);
  return j;
}

// how: 'screen' (show the room here) or 'host' (run it from this phone).
export async function resumeRoom(code, how) {
  const r = await fetch(`/api/rooms/${encodeURIComponent(code)}/${how}`, { method: 'POST' });
  return r.json();
}

export function ago(t, now = Date.now()) {
  const days = Math.floor((now - t) / 86400000);
  return days < 1 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
}

export function roomButtons(rooms) {
  if (!rooms.length) return '<p class="rooms-none">No saved games yet. A room is saved once its first clue is played.</p>';
  return `<div class="rooms">${rooms.map((r) => `<button type="button" class="room-pick" data-room="${esc(r.code)}"><b>${esc(r.code)}</b><small>${ago(r.lastPlayed)}</small></button>`).join('')}</div>`;
}
