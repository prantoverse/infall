// Audio features (bass / mid / treble / kick), adapted from AFTERIMAGE's audio engine
// (github.com/prantoverse/AFTERIMAGE, src/audio.js, MIT).
export class Listener {
  constructor(ctx, out = ctx.destination) {
    this.ctx = ctx; const a = (this.analyser = ctx.createAnalyser()); a.fftSize = 2048; a.smoothingTimeConstant = 0.55; a.connect(out); // volume comes after this point, so the visuals always react fully
    this.freq = new Uint8Array(a.frequencyBinCount); this.prev = new Float32Array(a.frequencyBinCount);
    this.f = { bass: 0, mid: 0, treble: 0, kick: 0 }; this.peaks = { bass: 0.2, mid: 0.2, treble: 0.2 }; this.avg = 0; this.since = 1; this.spec = new Float32Array(32); this.ceil = 0.3;
  }
  update(dt, active) {
    const f = this.f, smooth = (k, to, up, down) => { f[k] += (to - f[k]) * (1 - Math.exp(-dt * (to > f[k] ? up : down))); };
    f.kick *= Math.exp(-dt * 6);
    if (!active) { this.spec.fill(0); smooth('bass', 0.25, 10, 3); smooth('mid', 0.2, 10, 3); smooth('treble', 0.15, 10, 3); return f; }
    this.analyser.getByteFrequencyData(this.freq); const hz = this.ctx.sampleRate / 2048, n = this.freq.length;
    const band = (lo, hi) => { const a = Math.max(1, Math.floor(lo / hz)), b = Math.min(n - 1, Math.ceil(hi / hz)); let s = 0; for (let i = a; i <= b; i++) s += this.freq[i]; return s / ((b - a + 1) * 255); };
    const raw = { bass: band(30, 160), mid: band(300, 2000), treble: band(4000, 12000) }, decay = Math.exp(-dt * 0.22);
    for (const k of ['bass', 'mid', 'treble']) { this.peaks[k] = Math.max(raw[k], this.peaks[k] * decay, 0.06); const s = Math.min(1, Math.max(0, (raw[k] / this.peaks[k] - 0.3) / 0.7)); smooth(k, s * s * (3 - 2 * s), 22, 5); }
    // 32 log-spaced bands, 45 Hz to 9 kHz, shaped so peaks stand out
    let mx = 0; for (let i = 0; i < 32; i++) { const v = band(45 * Math.pow(200, i / 32), 45 * Math.pow(200, (i + 1) / 32)) * (0.75 + i / 60); mx = Math.max(mx, v); this.spec[i] = Math.pow(Math.min(1, v / this.ceil), 3); } this.ceil = Math.max(mx, this.ceil * Math.exp(-dt * 0.3), 0.15);
    const top = Math.min(n, Math.ceil(2500 / hz)); let flux = 0; for (let i = 1; i < top; i++) { const v = this.freq[i] / 255, d = v - this.prev[i]; if (d > 0) flux += d; this.prev[i] = v; } flux /= top;
    this.avg += (flux - this.avg) * (1 - Math.exp(-dt * 2.5)); this.since += dt;
    if (flux > this.avg * 1.55 + 0.006 && this.since > 0.11) { f.kick = Math.max(f.kick, 0.35 + Math.min(1, (flux / (this.avg + 1e-4) - 1) * 0.6) * 0.65); this.since = 0; }
    return f;
  }
}
