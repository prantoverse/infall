// The track list. Add a song in three steps:
//   1. songs/<id>.mp3 (music you made or may use)   2. art/<id>.jpg (square cover)
//   3. an entry here: { id, name, by, blurb, time, bpm, world: 'space' | 'dream' | 'after', mood: 0-3 (or hue: 0-1 for 'after'), art, chart: true }
// chart: true loads songs/<id>.json, the file that "Save file" in the chart editor gives you. One hand-made map becomes all
// four difficulties. Leave chart out and the song is mapped automatically.
// First Light is made by tools/first_light.py, Tidal Lock by renderSong(). The rest are by Syed The General, used with his permission.
export const SONGS = [
  { id: 'horizon', name: 'First Light', blurb: 'A fever dream at sunrise. Start here.', time: '1:02', world: 'dream', mood: 0, art: 'light', bpm: 124, bars: 32, chords: [[57, 60, 65], [58, 62, 65], [58, 62, 67], [57, 62, 64]], roots: [38, 34, 31, 33],
    hookA: [74, 0, 0, 77, 0, 0, 76, 0, 72, 0, 0, 74, 0, 0, 69, 0], hookB: [81, 0, 0, 79, 0, 0, 77, 0, 76, 0, 0, 77, 0, 0, 74, 72] },
  { id: 'tidal', name: 'Tidal Lock', blurb: 'Dark, fast, at the edge of a black hole', time: '1:06', world: 'space', mood: 1, art: 'tidal', bpm: 146, bars: 40, broken: true, chords: [[50, 57, 65], [50, 58, 65], [48, 55, 63], [45, 57, 61]], roots: [38, 34, 36, 33],
    hookA: [74, 0, 0, 77, 0, 0, 76, 0, 74, 0, 0, 69, 0, 0, 72, 0], hookB: [81, 0, 77, 0, 0, 82, 81, 0, 77, 0, 74, 0, 76, 0, 77, 73] },
  { id: 'ladyblue', name: 'Lady Blue', by: 'Syed The General', blurb: 'Steady, with quiet valleys', time: '3:44', world: 'tale', scene: 'ladyblue', hue: 0.6, art: 'ladyblue', bpm: 100, chart: true },
  { id: 'takeme', name: 'Take Me Away', by: 'Syed The General', blurb: 'Short and full of energy', time: '2:09', world: 'tale', scene: 'takeme', hue: 0.84, art: 'takeme', bpm: 140, chart: true },
  { id: 'aeon', name: 'AEON', by: 'Syed The General', blurb: 'Two big climbs', time: '2:25', world: 'tale', scene: 'aeon', hue: 0.1, art: 'aeon', bpm: 140, chart: true, finale: 140.6 },
  { id: 'decision', name: 'Decision', by: 'Syed The General', blurb: 'The long one. Pace yourself.', time: '4:46', world: 'tale', scene: 'decision', hue: 0.985, art: 'decision', bpm: 86, chart: true },
  { id: 'bundle', name: 'Bundle Bundle', by: 'Syed The General ft. Shadhokinz', blurb: 'The fastest track here', time: '3:27', world: 'tale', scene: 'bundle', hue: 0.56, art: 'bundle', bpm: 176, chart: true },
  // One run through all five album worlds, made by tools/make_remix.py. path: where each world begins, in seconds. Opens after finishing any `need` songs.
  { id: 'remix', name: 'Remix', by: 'Syed The General', blurb: 'Fall through all five worlds', time: '2:19', world: 'tale', scene: 'ladyblue', hue: 0.6, art: 'remix', bpm: 120, tag: '5 worlds', hot: 'Hot', chart: true, need: 3,
    path: [{ at: 0, scene: 'ladyblue', hue: 0.6 }, { at: 28.8, scene: 'decision', hue: 0.985 }, { at: 56.707, scene: 'takeme', hue: 0.84 }, { at: 84.136, scene: 'aeon', hue: 0.1 }, { at: 111.564, scene: 'bundle', hue: 0.56 }] },
];
/** Song sections, scaled to the song's length: intro, A, B, break, C, end. */
export const sectionOf = (g, bar) => { const k = g.bars - 32; return bar < 4 ? 'intro' : bar < 12 + k / 2 ? 'A' : bar < 20 + k / 2 ? 'B' : bar < 24 + k / 2 ? 'break' : bar < g.bars - 1 ? 'C' : 'end'; };
export const hookOf = (g, bar) => (['B', 'C'].includes(sectionOf(g, bar)) && bar % 4 !== 3 ? g.hookB : g.hookA);
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

export async function renderSong(g) {
  const { bars: BARS, chords, roots } = g, B = 60 / g.bpm;
  const len = BARS * 4 * B + 2.5, sr = 44100;
  const c = new OfflineAudioContext(2, Math.ceil(len * sr), sr);
  const out = c.createDynamicsCompressor(); out.threshold.value = -14; out.ratio.value = 5;
  const vol = c.createGain(); vol.gain.value = 0.72; out.connect(vol).connect(c.destination);
  const noise = c.createBuffer(1, sr, sr); { const d = noise.getChannelData(0); for (let i = 0; i < sr; i++) d[i] = Math.random() * 2 - 1; }
  // echo for the plucks
  const send = c.createGain(), dl = c.createDelay(1), fb = c.createGain(); dl.delayTime.value = B * 0.75; fb.gain.value = 0.36;
  send.connect(dl); dl.connect(fb).connect(dl); const wet = c.createGain(); wet.gain.value = 0.35; dl.connect(wet).connect(out);
  // large dark room
  const ir = c.createBuffer(2, sr * 2.6, sr); for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3.2); }
  const room = c.createConvolver(); room.buffer = ir; const rw = c.createGain(); rw.gain.value = 0.3; room.connect(rw).connect(out); dl.connect(room); send.connect(room);

  const env = (t, v, d) => { const e = c.createGain(); e.gain.setValueAtTime(0.0001, t); e.gain.exponentialRampToValueAtTime(v, t + 0.006); e.gain.exponentialRampToValueAtTime(0.0001, t + d); return e; };
  const osc = (type, f, t, d, v, dest, cut) => {
    const o = c.createOscillator(); o.type = type; o.frequency.value = f; const g = env(t, v, d); let n = o;
    if (cut) { const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 5; lp.frequency.setValueAtTime(cut, t); lp.frequency.exponentialRampToValueAtTime(cut * 0.25, t + d); o.connect(lp); n = lp; }
    n.connect(g); (dest || [out]).forEach((x) => g.connect(x)); o.start(t); o.stop(t + d + 0.02); return o;
  };
  const hit = (t, d, v, type, f, q = 1) => { const s = c.createBufferSource(); s.buffer = noise; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = env(t, v, d); s.connect(fl).connect(g).connect(out); s.start(t, Math.random() * 0.5); s.stop(t + d + 0.02); };
  const kick = (t) => { const o = osc('sine', 150, t, 0.3, 0.95); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(44, t + 0.11); };
  const clap = (t) => { [0, 0.011, 0.024].forEach((k) => hit(t + k, 0.13, 0.32, 'bandpass', 1700, 0.9)); };
  const tabla = (t, m, v) => { const o = osc('sine', hz(m), t, 0.2, v); o.frequency.setValueAtTime(hz(m) * 1.5, t); o.frequency.exponentialRampToValueAtTime(hz(m), t + 0.05); };

  for (let bar = 0; bar < BARS; bar++) {
    const t0 = bar * 4 * B, ch = chords[bar % 4], r = roots[bar % 4];
    const sec = sectionOf(g, bar);
    const s = B / 4;
    if (sec !== 'break' && sec !== 'end') { if (g.broken) (bar % 2 ? [0, 3, 10] : [0, 10, 13]).forEach((i) => kick(t0 + i * s)); else for (let i = 0; i < 4; i++) kick(t0 + i * B); }
    if (['A', 'B', 'C'].includes(sec)) { clap(t0 + B); clap(t0 + 3 * B); }
    if (sec !== 'end') for (let i = 0; i < 16; i++) if (i % 4 === 2 || (sec !== 'intro' && sec !== 'break')) hit(t0 + i * s, 0.04, i % 4 === 2 ? 0.2 : 0.07, 'highpass', 8500);
    if (sec === 'end') { kick(t0); clap(t0); ch.forEach((n) => osc('sawtooth', hz(n), t0, 2.2, 0.1, [out, send], 2400)); osc('triangle', hz(33), t0, 2, 0.5); continue; }
    if (['A','B','C'].includes(sec) && bar % 4 === 0) { const o = osc('sine', 90, t0, 1.6, 0.5); o.frequency.setValueAtTime(90, t0); o.frequency.exponentialRampToValueAtTime(30, t0 + 1.4); }
    // hand-drum pattern
    [[0, 57, .32], [3, 64, .2], [6, 60, .26], [8, 57, .3], [10, 64, .2], [11, 64, .16], [14, 60, .24]].forEach(([i, m, v]) => { if (sec !== 'intro' || bar > 1) tabla(t0 + i * s, m, v); });
    if (sec !== 'intro') if (g.broken) { for (const [i, d] of [[0, 1.4], [6, 0.9], [10, 1.4]]) for (const k of [0.994, 1.006]) osc('sawtooth', hz(r) * k, t0 + i * s, d * B, 0.2, null, sec === 'C' ? 900 : 420); } else for (let i = 0; i < 8; i++) if (sec !== 'break' || i % 4 === 0) osc('sawtooth', hz(r + (i % 2 ? 12 : 0)), t0 + (i + (sec === 'break' ? 0 : 0)) * B / 2, 0.24, 0.34, null, 480);
    ch.forEach((n) => osc('sawtooth', hz(n) * 1.003, t0, 4 * B * 0.95, sec === 'break' ? 0.06 : 0.035, [out, room], 1100));
    const h = hookOf(g, bar);
    if (sec !== 'intro' || bar > 1) h.forEach((n, i) => { if (n) osc('triangle', hz(n), t0 + i * s, 0.3, sec === 'break' ? 0.16 : 0.24, [out, send]); });
    if (sec === 'C') h.forEach((n, i) => { if (n) osc('square', hz(n - 12), t0 + i * s, 0.16, 0.05, [out, send], 3000); });
    if (sectionOf(g, bar + 1) !== sec && bar > 4) for (let i = 8; i < 16; i++) hit(t0 + i * s, 0.09, 0.08 + i * 0.012, 'bandpass', 1200 + i * 130);
  }
  return c.startRendering();
}
