// Generated maps. They follow the song's own melody: pitch picks the height, and each hand's
// slashes alternate so one cut flows into the next. Drum accents become taps.
import { hookOf, sectionOf } from './song.js';
export const TAP = 8; // d: 0..7 = slash direction in 45 degree steps (0 right, 2 up), 8 = tap
/** Difficulty levels. ahead: seconds a cube is visible. speed: units per second. settle: seconds before the hit when it stops
 *  spinning and the arrow is readable. turn: allowed angle error, as a share of 180 degrees. gap / dense: least seconds between hits.
 *  dbl: two cubes at once. flow: how many cut directions each hand uses. */
export const LEVELS = {
  easy: { ahead: 3.2, speed: 8, settle: 1.6, win: { perfect: 0.09, great: 0.17, good: 0.27 }, turn: 0.5, gap: 0.95, dense: 0.95, dbl: false, flow: 2 },
  normal: { ahead: 2.7, speed: 10, settle: 1.25, win: { perfect: 0.075, great: 0.145, good: 0.23 }, turn: 0.42, gap: 0.6, dense: 0.6, dbl: false, flow: 4 },
  hard: { ahead: 2.3, speed: 12.5, settle: 1, win: { perfect: 0.065, great: 0.12, good: 0.2 }, turn: 0.38, gap: 0.47, dense: 0.47, dbl: true, flow: 4 },
  insane: { ahead: 2.1, speed: 15, settle: 0.8, win: { perfect: 0.06, great: 0.115, good: 0.18 }, turn: 0.36, gap: 0.3, dense: 0.2, dbl: true, flow: 4 },
};
/** One hand-made map becomes every difficulty: keep the notes that fit the level's pace. */
export function thin(notes, L, beat) {
  const out = []; let last = -9; for (let i = 0; i < notes.length;) { let j = i; while (j < notes.length && notes[j].b - notes[i].b < 0.01) j++;
    if ((notes[i].b - last) * beat >= L.gap - 0.02 || L.gap < 0.4) { out.push(...(L.dbl ? notes.slice(i, j) : [notes[i]])); last = notes[i].b; } i = j; } return out;
}
/** Star rating, measured from the chart itself: busiest 4 seconds, average pace, two-at-once hits and how fast cubes arrive. */
export function starsOf(notes, beat, L) {
  if (notes.length < 2) return 0; const t = notes.map((n) => n.b * beat), w = t.map((x, i) => (i && x - t[i - 1] < 0.02 ? 0.4 : 1)); let peak = 0, sum = 0, j = 0, all = 0;
  for (let i = 0; i < t.length; i++) { sum += w[i]; all += w[i]; while (t[i] - t[j] > 4) sum -= w[j++]; peak = Math.max(peak, sum / 4); }
  return Math.max(0.5, Math.min(10, (0.6 * peak + 0.4 * all / Math.max(8, t[t.length - 1] - t[0])) * (1 + (3.2 - L.ahead) * 0.55) * (L.flow > 2 ? 1.12 : 1)));
}
const FLOW = [[6, 2, 5, 1], [6, 2, 7, 3]]; // per hand: down, up, diagonal out, diagonal back
export function makeMap(g, L) {
  const out = [], n = [0, 0], beat = 60 / g.bpm; let hand = 0, lastTap = 3, last = -9;
  const put = (b, c, r, d) => { if (!out.some((o) => Math.abs(o.b - b) < 0.01 && o.c === c && o.r === r)) out.push({ b, c, r, d }); };
  const both = (b, d0, d1, c = 0) => { put(b, c, 1, d0); if (L.dbl) put(b, 3 - c, 1, d1); last = b; };
  for (let bar = 2; bar < g.bars; bar++) {
    const sec = sectionOf(g, bar), h = hookOf(g, bar), t = bar * 4;
    const room = (g0, at = t) => { while (out.length && at - out[out.length - 1].b < g0) out.pop(); }; // clear space before a big hit
    if (sec === 'end') { room(L.gap / beat); both(t, TAP, TAP); continue; }
    if (sec === 'break' || sec === 'intro') { // breathe: taps that circle the hole, then one slash
      const ring = [[1, 2], [2, 2], [3, 1], [2, 0], [1, 0], [0, 1]], cnt = L.gap < 0.4 ? 4 : 2, k = (bar * cnt) % 6; room(L.gap / beat);
      for (let i = 0; i < cnt; i++) { const [c, r] = ring[(k + i) % 6]; last = t + i * (4 / cnt); put(last, c, r, TAP); }
      if (L.dbl && sec === 'break' && sectionOf(g, bar + 1) !== sec) both(t + 3.5, 2, 2, 1); continue;
    }
    const gap = (sec === 'C' ? L.dense : L.gap) / beat - 0.01;
    if (bar % 4 === 0) { room(gap); both(t, TAP, TAP); } // section hit
    h.forEach((m, i) => {
      const b = t + i / 4; if (!m || b - last < gap || (L.flow === 2 && i % 2)) return; last = b; // Easy stays on the half beat
      const r = m < 74 ? 0 : m < 79 ? 1 : 2, c = hand ? 2 + (i % 8 > 3 ? 1 : 0) : 1 - (i % 8 > 3 ? 1 : 0);
      if (i % 16 >= 12) { lastTap = 3 - lastTap; put(b, lastTap, r, TAP); } else put(b, c, r, FLOW[hand][n[hand]++ % L.flow]);
      hand = 1 - hand;
    });
    if (L.gap < 0.4 && bar % 4 === 3) { room(gap, t + 3.75); both(t + 3.75, 4, 0, 1); } // open the curtain
  }
  return out.sort((a, b) => a.b - b.b);
}
