// Generated maps. They follow the song's own melody: pitch picks the height, and each hand's
// slashes alternate so one cut flows into the next. Drum accents become taps.
import { hookOf, sectionOf } from './song.js';
export const TAP = 8; // d: 0..7 = slash direction in 45 degree steps (0 right, 2 up), 8 = tap
const FLOW = [[6, 2, 5, 1], [6, 2, 7, 3]]; // per hand: down, up, diagonal out, diagonal back
export function makeMap(g, hard) {
  const out = [], n = [0, 0]; let hand = 0, lastTap = 3;
  const put = (b, c, r, d) => { if (!out.some((o) => Math.abs(o.b - b) < 0.01 && o.c === c && o.r === r)) out.push({ b, c, r, d }); };
  for (let bar = 2; bar < g.bars; bar++) {
    const sec = sectionOf(g, bar), h = hookOf(g, bar), t = bar * 4;
    if (sec === 'end') { put(t, 0, 1, TAP); put(t, 3, 1, TAP); continue; }
    if (sec === 'break' || sec === 'intro') { // breathe: taps that circle the hole, then one slash
      const ring = [[1, 2], [2, 2], [3, 1], [2, 0], [1, 0], [0, 1]]; const k = (bar * (hard ? 4 : 2)) % 6, cnt = hard ? 4 : 2;
      for (let i = 0; i < cnt; i++) { const [c, r] = ring[(k + i) % 6]; put(t + i * (4 / cnt), c, r, TAP); }
      if (sec === 'break' && sectionOf(g, bar + 1) !== sec) { put(t + 3.5, 1, 1, 2); put(t + 3.5, 2, 1, 2); } continue;
    }
    if (bar % 4 === 0) { put(t, 0, 1, TAP); put(t, 3, 1, TAP); } // section hit: both hands
    let last = bar % 4 === 0 ? 0 : -9;
    h.forEach((m, i) => {
      if (!m) return; const b = i / 4, gap = hard ? (sec === 'C' ? 0.5 : 0.74) : (sec === 'C' ? 1 : 1.5); if (b - last < gap) return; last = b;
      const r = m < 74 ? 0 : m < 79 ? 1 : 2, c = hand ? 2 + (i % 8 > 3 ? 1 : 0) : 1 - (i % 8 > 3 ? 1 : 0);
      if (i % 16 >= 12) { lastTap = 3 - lastTap; put(t + b, lastTap, r, TAP); } else put(t + b, c, r, FLOW[hand][n[hand]++ % 4]);
      hand = 1 - hand;
    });
    if (hard && bar % 4 === 3) { put(t + 3.75, 1, 1, 4); put(t + 3.75, 2, 1, 0); } // open the curtain
  }
  return out.sort((a, b) => a.b - b.b);
}
