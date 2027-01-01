// Turns any decoded song into a map: find the hits, find the tempo, then choreograph.
// Everything runs in the browser. The song never leaves the device.
import { TAP } from './maps.js';
const SR = 22050, N = 1024, HOP = 256;
function fft(re, im) {
  const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let len = 2; len <= n; len <<= 1) { const a = (-2 * Math.PI) / len, wr = Math.cos(a), wi = Math.sin(a), h = len >> 1;
    for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let k = i; k < i + h; k++) { const xr = re[k + h] * cr - im[k + h] * ci, xi = re[k + h] * ci + im[k + h] * cr; re[k + h] = re[k] - xr; im[k + h] = im[k] - xi; re[k] += xr; im[k] += xi; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } } }
}
export async function analyse(buffer, progress = () => {}) {
  const oc = new OfflineAudioContext(1, Math.ceil(buffer.duration * SR), SR), s = oc.createBufferSource(); s.buffer = buffer; s.connect(oc.destination); s.start();
  const x = (await oc.startRendering()).getChannelData(0), F = Math.max(1, Math.floor((x.length - N) / HOP)), hz = SR / N;
  const win = new Float32Array(N); for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);
  const top = Math.floor(9000 / hz), prev = new Float32Array(top), low = new Float32Array(F), mid = new Float32Array(F), cen = new Float32Array(F), env = new Float32Array(F);
  const re = new Float32Array(N), im = new Float32Array(N), kLow = Math.ceil(170 / hz);
  for (let f = 0; f < F; f++) {
    for (let i = 0; i < N; i++) { re[i] = x[f * HOP + i] * win[i]; im[i] = 0; } fft(re, im);
    let l = 0, m = 0, num = 0, den = 1e-6;
    for (let k = 1; k < top; k++) { const v = Math.log1p(40 * Math.hypot(re[k], im[k]) / 60), d = v - prev[k]; prev[k] = v; if (d > 0) { if (k <= kLow) l += d; else m += d; if (k > kLow && k < 200) { num += d * Math.log2(k); den += d; } } }
    low[f] = l / kLow; mid[f] = m / (top - kLow); cen[f] = num / den; env[f] = low[f] * 0.6 + mid[f];
    if (f % 1500 === 0) { progress(f / F); await new Promise((r) => setTimeout(r)); }
  }
  // remove the slow part so quiet and loud passages compare fairly
  const flat = new Float32Array(F), half = 40; let sum = 0; for (let i = 0; i < Math.min(half, F); i++) sum += env[i];
  for (let f = 0; f < F; f++) { if (f + half < F) sum += env[f + half]; if (f - half - 1 >= 0) sum -= env[f - half - 1]; flat[f] = Math.max(0, env[f] - (sum / (Math.min(F, f + half + 1) - Math.max(0, f - half))) * 1.15); }
  const fps = SR / HOP, t0 = N / 2 / SR, wave = (fq, h = 1) => { let c = 0, q = 0; const w = 2 * Math.PI * fq * h / fps; for (let f = 0; f < F; f++) if (flat[f]) { c += flat[f] * Math.cos(w * f); q += flat[f] * Math.sin(w * f); } return [Math.hypot(c, q), Math.atan2(q, c)]; };
  // tempo: autocorrelation picks the neighbourhood, a fine frequency search pins it down
  let best = 0, bpm = 120; const ac = (lag) => { const a = Math.floor(lag), w = lag - a; let v = 0; for (let f = 0; f + a + 1 < F; f++) v += flat[f] * (flat[f + a] * (1 - w) + flat[f + a + 1] * w); return v / Math.max(1, F - a); };
  for (let b = 70; b <= 180; b += 1) { const L = (60 / b) * fps, v = (ac(L) + 0.6 * ac(L * 2) + 0.4 * ac(L * 4)) * Math.exp(-0.5 * Math.pow(Math.log2(b / 122) / 0.7, 2)); if (v > best) { best = v; bpm = b; } }
  // syncopated songs can fool the first guess by a third, so let related tempos compete on how well hits sit on their grid
  let bm = -1, fine = bpm; for (const [r, bias] of [[1, 1.12], [1.5, 1], [2 / 3, 1], [4 / 3, 1], [0.75, 1]]) { const c = bpm * r; if (c < 68 || c > 190) continue; const w = 1.5 * r;
    let v1 = -1, f1 = c; for (let b = c - w; b <= c + w; b += 0.02) { const v = wave(b / 60)[0] + 0.7 * wave(b / 60, 2)[0] + 0.7 * wave(b / 60, 4)[0]; if (v > v1) { v1 = v; f1 = b; } } if (v1 * bias > bm) { bm = v1 * bias; fine = f1; } }
  if (Math.abs(fine - Math.round(fine)) < 0.06) fine = Math.round(fine); bpm = fine;
  const beat = 60 / bpm; let offset = (wave(bpm / 60)[1] / (2 * Math.PI)) * beat + t0; offset = ((offset % beat) + beat) % beat;
  const loose = offset;
  // hits
  const hits = []; for (let f = 3; f < F - 3; f++) { const v = flat[f]; if (v <= 0) continue; let pk = true; for (let k = -3; k <= 3; k++) if (flat[f + k] > v) { pk = false; break; } if (pk) hits.push({ t: f / fps + t0, v, low: low[f] / (low[f] + mid[f] + 1e-6), cen: cen[f] }); }
  // syncopated songs can land the grid between the hits: line up the sixteenths, and keep that if more hits sit on it
  { const s = beat / 4, fit = (o) => { let n = 0, d = 0; for (const h of hits) { const e = (h.t - o) / s; d += h.v; if (Math.abs(e - Math.round(e)) * s < 0.03) n += h.v; } return n / Math.max(1e-6, d); }; let o = (wave(bpm / 60, 4)[1] / (2 * Math.PI)) * s + t0; o += Math.round((loose - o) / s) * s; o = ((o % beat) + beat) % beat; if (fit(o) > fit(loose) + 0.03) offset = o; }
  const sorted = hits.map((h) => h.v).sort((a, b) => a - b), floor = (sorted[Math.floor(sorted.length * 0.9)] || 0) * 0.16;
  progress(1); return { bpm, offset, duration: buffer.duration, hits: hits.filter((h) => h.v > floor) };
}
const FLOW = [[6, 2, 5, 1], [6, 2, 7, 3]];
/** Shared choreography: hands take turns, each hand's cuts reverse, pitch sets height. */
export class Choreographer {
  constructor(L) { this.L = L; this.hand = 0; this.n = [0, 0]; this.avg = 6; this.last = -9; this.k = 0; }
  next(h) {
    const out = [], quick = h.t - this.last < 0.3; this.last = h.t; this.k++; const up = h.cen - this.avg; this.avg += up * 0.12; const r = up > 0.22 ? 2 : up < -0.22 ? 0 : 1, H = this.hand; this.hand = 1 - H;
    if (h.big && this.L.dbl && !quick) return [{ c: 0, r: 1, d: TAP }, { c: 3, r: 1, d: TAP }];
    const outer = this.k % 4 < 2 ? 0 : 1, c = H ? 2 + outer : 1 - outer;
    out.push(h.tap ? { c, r, d: TAP } : { c, r, d: FLOW[H][this.n[H]++ % this.L.flow] }); return out;
  }
}
export function mapFrom(a, L) {
  const beat = 60 / a.bpm, gap = L.gap < 0.4 ? 0.23 : L.gap, rated = a.hits.filter((h) => h.t > 2.2 && h.t < a.duration - 0.4).map((h) => {
    const b = (h.t - a.offset) / beat, q = Math.round(b * 4) / 4, off = Math.abs(b - q) * beat, on = off < 0.035; // snap when close, otherwise trust the ear
    return { ...h, t: on ? a.offset + q * beat : h.t, w: h.v * (on ? (q % 1 === 0 ? 1.7 : q % 0.5 === 0 ? 1.25 : 1) : 0.75) }; }).sort((x, y) => y.w - x.w);
  const keep = [], slot = new Map(); for (const h of rated) { const s = Math.floor(h.t / gap); let ok = true; for (let i = s - 1; i <= s + 1 && ok; i++) for (const o of slot.get(i) || []) if (Math.abs(o.t - h.t) < gap - 0.005) { ok = false; break; } if (ok) { keep.push(h); if (!slot.has(s)) slot.set(s, []); slot.get(s).push(h); } }
  const lows = keep.map((h) => h.low).sort((x, y) => x - y), lt = lows[Math.floor(lows.length * 0.68)] ?? 1; keep.forEach((h, i) => { h.tap = h.low >= lt; h.big = i < keep.length * 0.05; });
  const ch = new Choreographer(L), out = []; keep.sort((x, y) => x.t - y.t).forEach((h) => ch.next(h).forEach((n) => out.push({ ...n, b: (h.t - a.offset) / beat }))); return out;
}
