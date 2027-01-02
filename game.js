import * as THREE from 'three';
import { SONGS } from './song.js';
import { makeMap, starsOf, thin, LEVELS, TAP } from './maps.js';
import { analyse, mapFrom, Choreographer } from './automap.js';
import { Listener } from './listen.js';
import { makeWorld, TIERS } from './world.js';
import { startCamera, stopCamera, hands, cam as eye } from './camera.js';

// An older cached page with newer code: fetch the matching page once.
const shell = window.InfallApp || null, APP = !!shell; // inside the Android app, a small native shell handles sharing and the back button
const VERSION = '0102155311';
if (document.documentElement.dataset.v !== VERSION) { let tried = VERSION; try { tried = sessionStorage.getItem('infall-refresh'); sessionStorage.setItem('infall-refresh', VERSION); } catch { /* storage blocked: do not risk a loop */ } if (tried !== VERSION) { location.reload(); await new Promise(() => {}); } }
const UIF = getComputedStyle(document.documentElement).getPropertyValue('--ui').trim() + ',sans-serif';
const $ = (id) => document.getElementById(id);
const COLS = 4, ROWS = 3, GAP = 1.3;               // hit plane: 4 x 3 cells at z = 0
const lv = () => LEVELS[diff] || LEVELS.normal;    // speed, timing and leniency; your own charts play at Normal pace
// Settings, remembered on this device. Volumes are 0 to 100.
const DEFAULTS = { master: 80, music: 100, hits: 65, hum: 40, mute: false, calm: matchMedia('(prefers-reduced-motion: reduce)').matches, gfx: 'auto', buzz: true };
const cfg = { ...DEFAULTS }; try { const o = JSON.parse(localStorage.getItem('infall-settings') || '{}'); for (const k in DEFAULTS) if (typeof o[k] === typeof DEFAULTS[k]) cfg[k] = typeof o[k] === 'number' ? Math.min(100, Math.max(0, o[k])) : o[k]; } catch { /* storage blocked */ }
let reduce = cfg.calm;
const DELAY = LEVELS.easy.ahead + 0.25;                        // how far a shared tab is held back so cubes can fly

// ---------------------------------------------------------------- songs and maps
// The remix sits second, where everyone sees what they are playing toward
document.getElementById('tracks').innerHTML = SONGS.map((g, i) => [g.hot ? 0.5 : i, g, i]).sort((a, b) => a[0] - b[0]).map(([, g, i]) => `<button class="song" data-s="${i}"><span class="cov"><img src="art/${g.art}.jpg" alt=""><em></em></span><span><b>${g.name}${g.hot ? `<em class="hot">${g.hot}</em>` : ''}</b><i>${g.by || g.blurb}</i></span><u>${g.time}<i>${g.tag || `${g.bpm} BPM`}</i></u></button>`).join('');
const packs = {}; // songs that ship as a file: tempo, offset and charts once loaded
let diff = 'easy', camOn = false;
// Notes: { b: beat, c: column, r: row, d: direction }. Time in seconds = OFF + b * BEAT.
let BEAT = 60 / SONGS[0].bpm, OFF = 0, END = SONGS[0].bars * 4, track = SONGS[0].id, trackName = SONGS[0].name;
const charts = { mine: [] }, rendered = {};
const mouseOnly = !matchMedia('(any-pointer: coarse)').matches;
const build = (make) => { for (const k in LEVELS) charts[k] = make(LEVELS[k]); };
/** One cursor cannot hit two cubes at once, so mouse play keeps only the first of each pair. */
const playable = (d) => (mouseOnly && !camOn && d !== 'mine' ? charts[d].filter((n, i, a) => !i || n.b - a[i - 1].b > 0.01) : charts[d]);
build((L) => makeMap(SONGS[0], L));
const isOwn = () => SONGS.some((g) => g.id === track);
const T = (n) => OFF + n.b * BEAT;
const readMine = () => { try { const a = JSON.parse(localStorage.getItem('infall:' + track)); return Array.isArray(a) ? a : []; } catch { return []; } };
const save = () => { try { localStorage.setItem('infall:' + track, JSON.stringify(charts.mine)); } catch { /* storage blocked */ } };
charts.mine = readMine();
let mode = 'menu', busy = '';

// ---------------------------------------------------------------- audio
const AC = window.AudioContext || window.webkitAudioContext;
const ac = new AC(); let song = null, src = null, startAt = 0, cursor = 0, playing = false;
const vol = {}; for (const k of ['master', 'music', 'hits', 'hum']) { vol[k] = ac.createGain(); vol[k].connect(k === 'master' ? ac.destination : vol.master); }
const loud = (k) => (k === 'master' && cfg.mute ? 0 : (cfg[k] / 100) ** 2); for (const k in vol) vol[k].gain.value = loud(k); // squared, so the slider feels even to the ear
const ear = new Listener(ac, vol.music);
const jobs = {}, got = {}, held = [];
/** A decoded song is big (about 20 MB a minute), so only the latest few stay in memory. */
function keep(id, buf) { rendered[id] = buf; held.push(id); while (held.length > (phone.matches ? 2 : 3)) { const i = held.findIndex((x) => x !== track && x !== id), o = held.splice(i, 1)[0]; delete rendered[o]; delete jobs[o]; got[o] = 0; } }
/** Built-in songs ship as audio files (song.js is the synth that made them). Reports real download progress. */
function loadSong(g) {
  return (jobs[g.id] ||= (async () => {
    const r = await fetch(`songs/${g.id}.mp3`, { credentials: 'same-origin' }); if (!r.ok) throw new Error(r.status); const size = +r.headers.get('content-length') || 1.3e6, rd = r.body.getReader(), parts = []; let n = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; got[g.id] = Math.min(0.95, (n / size) * 0.95); bar(); }
    const buf = await ac.decodeAudioData(await new Blob(parts).arrayBuffer()); got[g.id] = 1; keep(g.id, buf); return buf;
  })().catch((e) => { delete jobs[g.id]; got[g.id] = 0; throw e; }));
}
function bar() { const m = /(\d+)%/.exec(busy), v = m ? m[1] / 100 : live || song ? 1 : got[track] || 0.03, el = $('load'); el.classList.toggle('done', v >= 1); el.setAttribute('aria-valuenow', Math.round(v * 100)); el.firstElementChild.style.transform = `scaleX(${v})`; }
// The calm: a low, slow chord that breathes under the menu and stops for any music
let pad = null;
function calm(on) {
  if (on && !pad && ac.state === 'running') { const g = ac.createGain(), f = ac.createBiquadFilter(), l = ac.createOscillator(), lg = ac.createGain(); f.type = 'lowpass'; f.frequency.value = 420; l.frequency.value = 0.06; lg.gain.value = 190; l.connect(lg).connect(f.frequency); l.start(); g.gain.value = 0; f.connect(g).connect(vol.hum);
    for (const [hz, v] of [[55, 0.5], [82.41, 0.34], [110.3, 0.26], [164.6, 0.16], [220.7, 0.09], [277.4, 0.05]]) { const o = ac.createOscillator(), og = ac.createGain(); o.type = hz < 100 ? 'triangle' : 'sawtooth'; o.frequency.value = hz; og.gain.value = v; o.connect(og).connect(f); o.start(); } pad = g; }
  if (pad) pad.gain.setTargetAtTime(on ? 0.16 : 0, ac.currentTime, on ? 1.4 : 0.15);
}
/** The chaos: a rising breath, then the floor drops out as the world opens. */
function awaken(len) {
  world.awaken(); const t = ac.currentTime, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), o = ac.createOscillator(), og = ac.createGain(); s.buffer = nb; s.loop = true; f.type = 'bandpass'; f.Q.value = 2.2; f.frequency.setValueAtTime(180, t); f.frequency.exponentialRampToValueAtTime(3800, t + len);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.2, t + len * 0.94); g.gain.linearRampToValueAtTime(0, t + len); s.connect(f).connect(g).connect(vol.hits); s.start(t); s.stop(t + len);
  o.frequency.setValueAtTime(95, t + len); o.frequency.exponentialRampToValueAtTime(28, t + len + 0.9); og.gain.setValueAtTime(0, t); og.gain.setValueAtTime(0.7, t + len); og.gain.exponentialRampToValueAtTime(0.001, t + len + 1.1); o.connect(og).connect(vol.hits); o.start(t + len); o.stop(t + len + 1.2);
}
// A taste of the song when you pick it
let pv = null, pvT = 0, wantPreview = false;
function hush() {
  clearTimeout(pvT); document.body.classList.remove('pv'); if (!pv) return; const p = pv, t = ac.currentTime, v = p.g.gain.value; pv = null;
  p.g.gain.cancelScheduledValues(t); p.g.gain.setValueAtTime(v, t); p.g.gain.linearRampToValueAtTime(0, t + 0.12); p.s.stop(t + 0.15); setTimeout(() => p.g.disconnect(), 300);
}
/** The liveliest 32 beats, read from the busiest chart: that is the part you hear when picking a song. */
function highlight() { const n = charts.insane; let best = 0, at = 0; for (let b = 0; b + 32 <= END; b += 16) { let c = 0; for (const x of n) if (x.b >= b && x.b < b + 32) c++; if (c > best) { best = c; at = b; } } return Math.max(0, OFF + at * BEAT); }
function preview() {
  hush(); if (!song || live || mode !== 'menu' || document.hidden) return; const s = ac.createBufferSource(), g = ac.createGain(), from = highlight(), len = Math.min(16, song.duration - from), t = ac.currentTime + 0.03; s.buffer = song;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.7, t + 0.25); g.gain.setValueAtTime(0.7, t + len - 1.2); g.gain.linearRampToValueAtTime(0, t + len); s.connect(g).connect(ear.analyser); s.start(t, from, len); pv = { s, g }; document.body.classList.add('pv'); pvT = setTimeout(preview, len * 1000 + 350);
}
/** How loud the song is at a moment, 0 to 1, compared with its own loudest part. Album worlds rise and sink with it. */
const curves = new WeakMap(); function loudAt(t) { if (!song) return 0.7; let c = curves.get(song); if (!c) { const d = song.getChannelData(0), n = Math.floor(song.sampleRate / 4), N = Math.ceil(d.length / n), r = new Float32Array(N); for (let i = 0; i < N; i++) { let s = 0, k = 0; for (let j = i * n; j < Math.min(d.length, (i + 1) * n); j += 9) { s += d[j] * d[j]; k++; } r[i] = Math.sqrt(s / Math.max(1, k)); } const top = [...r].sort((a, b) => a - b)[Math.floor(N * 0.9)] || 1; c = r.map((_, i) => { let s = 0, k = 0; for (let j = Math.max(0, i - 2); j <= Math.min(N - 1, i + 3); j++) { s += r[j]; k++; } return Math.min(1, Math.max(0, 1 + (20 * Math.log10(s / k / top + 1e-6)) / 13)); }); curves.set(song, c); } return c[Math.min(c.length - 1, Math.max(0, Math.floor(t * 4)))] ?? 0; }
let lastOwn = 0;
async function useOwn(i = lastOwn) {
  const g = SONGS[i]; lastOwn = i; stopLive(true); track = g.id; trackName = g.name; song = rendered[g.id] || null; const use = (p) => { BEAT = 60 / p.bpm; OFF = p.off; END = p.end; Object.assign(charts, p.charts); };
  if (g.hookA) { BEAT = 60 / g.bpm; OFF = 0; END = g.bars * 4; build((L) => makeMap(g, L)); } else if (packs[g.id]) use(packs[g.id]); else { BEAT = 60 / g.bpm; OFF = 0; END = 64; build(() => []); song = null; }
  charts.mine = readMine(); refresh(); if (song) { if (wantPreview) preview(); return; }
  try {
    const b = await loadSong(g); if (!g.hookA && !packs[g.id]) packs[g.id] = await pack(g, b);
    if (track === g.id) { if (packs[g.id]) use(packs[g.id]); song = b; if (wantPreview) preview(); }
  } catch { if (track === g.id) busy = 'That track failed to load. Check your connection, or try your own song.'; } refresh();
}
/** Maps made ahead of time, stored as [beat, column, row, cut] so a long song opens without a wait. */
const unpack = (l) => Object.fromEntries(Object.entries(l).map(([k, v]) => [k, v.map(([b, c, r, d]) => ({ b, c, r, d }))]));
/** A shipped song: its hand-made map if it has one, otherwise mapped by ear. */
async function pack(g, buf) {
  const levels = {}; if (g.chart) { const r = await fetch(`songs/${g.id}.json`); if (!r.ok) throw new Error(r.status); const j = await r.json(); if (j.levels) return { bpm: j.bpm, off: j.offset, end: j.end, charts: unpack(j.levels) }; const notes = [...j.notes].sort((x, y) => x.b - y.b), beat = 60 / j.bpm, off = j.offset || 0; for (const k in LEVELS) levels[k] = thin(notes, LEVELS[k], beat); return { bpm: j.bpm, off, end: Math.floor((buf.duration - off) / beat), charts: levels }; }
  const a = await analyse(buf); for (const k in LEVELS) levels[k] = mapFrom(a, LEVELS[k]); return { bpm: a.bpm, off: a.offset, end: Math.floor((buf.duration - a.offset) / (60 / a.bpm)), charts: levels };
}
let job = 0;
async function useFile(file) {
  if (!file) return; hush(); wantPreview = false; const id = ++job; stopLive(); $('play').disabled = true; busy = 'Reading the song'; refresh();
  try {
    const buf = await ac.decodeAudioData(await file.arrayBuffer()); if (id !== job) return;
    if (buf.duration > 900) throw new Error('long'); if (buf.duration < 8) throw new Error('short');
    const a = await analyse(buf, (p) => { if (id === job) { busy = `Mapping the song, ${Math.round(p * 100)}%`; refresh(); } }); if (id !== job) return;
    song = buf; track = `${file.name}|${Math.round(buf.duration)}`; trackName = file.name.replace(/\.[^.]+$/, ''); BEAT = 60 / a.bpm; OFF = a.offset; END = Math.floor((buf.duration - OFF) / BEAT);
    build((L) => mapFrom(a, L)); charts.mine = readMine(); busy = ''; if (diff === 'mine' && !charts.mine.length) diff = 'easy'; shelve({ key: track, name: trackName, dur: buf.duration, bpm: a.bpm, off: OFF, end: END, levels: Object.fromEntries(Object.keys(LEVELS).map((k) => [k, charts[k]])), file, at: Date.now() }); refresh(); preview();
  } catch (e) { if (id !== job) return; busy = e.message === 'long' ? 'That song is over 15 minutes. Try a shorter one.' : e.message === 'short' ? 'That clip is too short to map.' : 'This browser could not read that file. Try an MP3, WAV or M4A.'; refresh(); }
}
// Songs the player added: each becomes a row in the list. They are kept in this device's own storage and never sent anywhere.
const SHELF = 12; let shelf = [];
const songBox = (() => { let db = null; const open = () => (db ||= new Promise((ok, no) => { const q = indexedDB.open('infall', 1); q.onupgradeneeded = () => q.result.createObjectStore('songs', { keyPath: 'key' }); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); })), run = async (how, f) => { try { const d = await open(); return await new Promise((ok, no) => { const t = d.transaction('songs', how), q = f(t.objectStore('songs')); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error); }); } catch { return null; } }; // storage blocked or full: the song still plays, it just is not kept
  return { all: () => run('readonly', (o) => o.getAll()), put: (x) => run('readwrite', (o) => o.put(x)), drop: (k) => run('readwrite', (o) => o.delete(k)) }; })();
function shelve(x) { shelf = [x, ...shelf.filter((y) => y.key !== x.key)]; songBox.put(x); for (const y of shelf.splice(SHELF)) songBox.drop(y.key); rows(); $('ownSongs').firstElementChild?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
/** Opens a song that was added before. Its map is saved, so there is no wait for the mapping. */
async function useShelf(x) {
  const id = ++job; hush(); wantPreview = false; stopLive(); song = null; track = x.key; trackName = x.name; BEAT = 60 / x.bpm; OFF = x.off; END = x.end; Object.assign(charts, x.levels); charts.mine = readMine(); if (diff === 'mine' && !charts.mine.length) diff = 'easy'; busy = 'Reading the song'; refresh();
  try { const buf = await ac.decodeAudioData(await x.file.arrayBuffer()); if (id !== job) return; song = buf; busy = ''; refresh(); preview(); } catch { if (id !== job) return; busy = 'That song could not be opened. Add the file again.'; refresh(); }
}
function rows() {
  $('ownSongs').replaceChildren(...shelf.map((x) => { const d = document.createElement('div'), b = document.createElement('button'), r = document.createElement('button'); d.className = 'mineRow'; b.className = 'song'; b.dataset.own = x.key; b.innerHTML = '<span class="cov"><img src="art/own.jpg" alt=""><em></em></span><span><b></b><i>Your song</i></span><u></u>'; b.querySelector('b').textContent = x.name; b.onclick = () => { ac.resume(); useShelf(x); };
    r.className = 'rm'; r.textContent = '×'; r.setAttribute('aria-label', `Remove ${x.name}`); let armed = 0; r.onclick = () => { if (Date.now() - armed > 3000) { armed = Date.now(); r.textContent = 'Remove?'; d.classList.add('ask'); setTimeout(() => { r.textContent = '×'; d.classList.remove('ask'); }, 3000); return; } shelf = shelf.filter((y) => y !== x); songBox.drop(x.key); rows(); if (track === x.key) { job++; busy = ''; hush(); wantPreview = true; useOwn(0); } else refresh(); }; d.append(b, r); return d; })); refreshRows();
}
function refreshRows() { for (const b of document.querySelectorAll('[data-own]')) { const x = shelf.find((y) => y.key === b.dataset.own), p = bestOf(b.dataset.own, diff), u = b.lastElementChild, sec = Math.round(x.dur); b.classList.toggle('on', !live && track === x.key); u.innerHTML = p ? `<em class="gr" data-r="${'SABCF'.includes(p.r) ? p.r : 'C'}">${'SABCF'.includes(p.r) ? p.r : 'C'}</em><i>${num(+p.s || 0)}</i>` : `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}<i>${Math.round(+x.bpm)} BPM</i>`; } }
songBox.all().then((a) => { if (!a?.length) return; const have = new Set(shelf.map((x) => x.key)); shelf = [...shelf, ...a.filter((x) => x?.file && x.levels && !have.has(x.key)).sort((x, y) => y.at - x.at)]; rows(); });
// Shared tab: we listen now, but play it DELAY seconds later, so every hit is known in advance.
let live = null;
async function useTab() {
  hush(); wantPreview = false;
  try {
    const opt = { video: true, audio: { suppressLocalAudioPlayback: true, echoCancellation: false, noiseSuppression: false, autoGainControl: false }, selfBrowserSurface: 'exclude' };
    if (window.CaptureController) { const cc = new CaptureController(); opt.controller = cc; var keep = () => { try { cc.setFocusBehavior('no-focus-change'); } catch { /* window share */ } }; }
    const st = await navigator.mediaDevices.getDisplayMedia(opt); keep?.(); const tr = st.getAudioTracks()[0];
    if (!tr) { st.getTracks().forEach((x) => x.stop()); busy = 'No sound came through. Pick a tab and switch on "Also share tab audio".'; refresh(); return; }
    job++; stopLive(); await ac.resume(); const node = ac.createMediaStreamSource(new MediaStream([tr])), delay = ac.createDelay(4); delay.delayTime.value = DELAY;
    const scout = ac.createAnalyser(); scout.fftSize = 1024; scout.smoothingTimeConstant = 0; node.connect(scout); node.connect(delay); delay.connect(ear.analyser);
    song = null; live = { st, node, delay, scout, freq: new Uint8Array(512), prev: new Float32Array(512), avg: 0, last: -9, ch: null }; tr.onended = () => { if (live?.st === st) { if (mode === 'play') finish(); stopLive(); refresh(); } };
    track = 'tab'; trackName = 'Live from a browser tab'; BEAT = 0.5; OFF = 0; END = 1e9; if (diff === 'mine') diff = 'easy'; busy = tr.getSettings().suppressLocalAudioPlayback === false || !('suppressLocalAudioPlayback' in navigator.mediaDevices.getSupportedConstraints()) ? 'If you hear the song twice, this browser cannot mute the tab. Chrome on a computer works best.' : ''; refresh();
  } catch (e) { busy = e.name === 'NotAllowedError' ? '' : 'Tab sharing did not start. Uploading a song works everywhere.'; refresh(); }
}
function stopLive(quiet) { if (!live) return; const l = live; live = null; l.st.getTracks().forEach((x) => x.stop()); l.node.disconnect(); l.delay.disconnect(); if (track === 'tab' && !quiet) useOwn(); }
function scoutLive() {
  const l = live; l.scout.getByteFrequencyData(l.freq); const hz = ac.sampleRate / 1024, kl = Math.ceil(170 / hz), top = Math.min(511, Math.ceil(9000 / hz)); let lo = 0, mi = 0, num = 0, den = 1e-6;
  for (let i = 1; i < top; i++) { const v = l.freq[i] / 255, d = v - l.prev[i]; l.prev[i] = v; if (d > 0) { if (i <= kl) lo += d; else { mi += d; num += d * Math.log2(i); den += d; } } }
  lo /= kl; mi /= top - kl; const e = lo * 0.6 + mi, t = ac.currentTime - startAt + DELAY - 0.02, L = lv();
  if (e > l.avg * 1.7 + 0.012 && t - l.last > (L.gap < 0.4 ? 0.24 : L.gap)) { l.last = t; l.ch ||= new Choreographer(L); const low = lo / (lo + mi + 1e-6); l.lm = l.lm === undefined ? low : l.lm + (low - l.lm) * 0.1;
    for (const n of l.ch.next({ t, cen: num / den, tap: low > l.lm * 1.12, big: e > l.avg * 5 + 0.05 })) { run.notes.push({ ...n, b: t / BEAT }); run.total++; } }
  l.avg += (e - l.avg) * 0.08; while (run.notes.length && run.notes[0].done) run.notes.shift();
}
const lat = () => ac.outputLatency || ac.baseLatency || 0;
const now = () => (playing ? ac.currentTime - startAt - lat() : OFF + cursor * BEAT); // song time you hear, in seconds
function start(fromBeat, lead = 0) {
  halt(); ac.resume(); if (live) { startAt = ac.currentTime; playing = true; return; }
  src = ac.createBufferSource(); src.buffer = song; src.connect(ear.analyser);
  const t = ac.currentTime + 0.08 + lead, off = Math.max(0, OFF + fromBeat * BEAT); src.start(t, off); startAt = t - off; playing = true;
}
function halt() { hush(); if (src) { try { src.stop(); } catch { /* done */ } src.disconnect(); src = null; } playing = false; }
const nb = ac.createBuffer(1, ac.sampleRate * 0.2, ac.sampleRate); { const d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
function chop(good) {
  const t = ac.currentTime, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = nb;
  f.type = 'bandpass'; f.Q.value = 1.4; f.frequency.setValueAtTime(good ? 4200 : 900, t); f.frequency.exponentialRampToValueAtTime(good ? 1200 : 300, t + 0.09);
  g.gain.setValueAtTime(good ? 0.5 : 0.25, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.12); s.connect(f).connect(g).connect(vol.hits); s.start(t);
}

// ---------------------------------------------------------------- scene
const world = makeWorld($('gl'), reduce), { scene, cam } = world; world.onQuality = () => resize();
const fx = $('fx'), g2 = fx.getContext('2d'), tl = $('tl'), t2 = tl.getContext('2d'); let W = 1, H = 1, DPR = 1;
const pos = (n) => new THREE.Vector3((n.c - (COLS - 1) / 2) * GAP, (n.r - (ROWS - 1) / 2) * GAP, 0);
const isTap = (n) => n.d === TAP, ang = (n) => (isTap(n) ? 0 : (n.d * Math.PI) / 4);
const shown = new Map(), bits = [];
function drop(n) { const m = shown.get(n); if (m) { scene.remove(m, m.userData.g); m.userData.g.material.dispose(); shown.delete(n); } }
function clearAll() { [...shown.keys()].forEach(drop); bits.splice(0).forEach((b) => scene.remove(b.g)); }
function show(n, left) {
  let m = shown.get(n);
  if (!m) { m = world.cube(isTap(n)); m.rotation.z = ang(n); const g = world.guide(isTap(n)); g.position.copy(pos(n)); m.userData = { tap: isTap(n), g }; scene.add(m, g); shown.set(n, m); if (playing) world.wave(isTap(n)); }
  const L = lv(), p = pos(n), k = Math.min(1, Math.max(0, (left - L.settle) / (L.ahead - L.settle))), e = k * k * (3 - 2 * k), z = -left * L.speed - e * 26, th = world.throat(z);
  m.position.set(p.x * (1 - e), p.y * (1 - e) + th * e, z); m.scale.setScalar(0.96); m.rotation.y = reduce ? 0 : e * 2.6; m.rotation.x = 0;
  const q = Math.min(1, Math.max(0, left / (L.settle * 0.6 + 0.27))), g = m.userData.g; g.material.opacity = left < 0 ? 0.9 : Math.pow(1 - q, 1.4) * 0.9; g.scale.setScalar(1 + q * 1.5);
}
function split(n, a) {
  const p = shown.get(n)?.position.clone() || pos(n), tap = isTap(n), col = new THREE.Color(...(tap ? [1, 0.3, 0.05] : [0.26, 0.12, 1])); world.burst(p, col, tap ? 34 : 26, tap ? null : a); world.flare(p, tap, a);
  for (const s of [1, -1]) { const g = world.half(tap, s); g.position.copy(p); g.rotation.z = a; g.scale.setScalar(0.94); scene.add(g); const nx = -Math.sin(a) * s, ny = Math.cos(a) * s, f = tap ? 5.5 : 7.5;
    bits.push({ g, v: new THREE.Vector3(nx * f + (tap ? 0 : Math.cos(a) * 2.4), ny * f + (tap ? 0 : Math.sin(a) * 2.4) + 0.6, tap ? -14 : 1), w: s * 5, t: 0 }); }
}
function resize() {
  W = innerWidth; H = innerHeight; DPR = Math.min(devicePixelRatio || 1, 2); 
  fx.width = W * DPR; fx.height = H * DPR; g2.setTransform(DPR, 0, 0, DPR, 0, 0);
  const edH = mode === 'edit' ? $('ed').offsetHeight : 0, vh = H - edH;
  const k = Math.tan((cam.fov * Math.PI) / 360);
  const need = Math.max((ROWS * GAP + 1.9) / (2 * k * (vh / H)), (COLS * GAP + 0.7) / (2 * k * (W / H)));
  world.layout(W, H, edH, need);
  tl.width = tl.clientWidth * DPR; tl.height = tl.clientHeight * DPR;
}
addEventListener('resize', resize);
const v3 = new THREE.Vector3();
const toScreen = (p) => { v3.copy(p).project(cam); return { x: (v3.x + 1) / 2 * W, y: (1 - v3.y) / 2 * H }; };
const cellPx = () => { const a = toScreen(new THREE.Vector3(0, 0, 0)), b = toScreen(new THREE.Vector3(GAP, 0, 0)); return b.x - a.x; };
function cellAt(x, y) { let best = null, bd = 1e9; for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) { const s = toScreen(pos({ c, r })), d = Math.hypot(s.x - x, s.y - y); if (d < bd) { bd = d; best = { c, r }; } } return bd < cellPx() * 1.1 ? best : null; }

// ---------------------------------------------------------------- play
let run = null, auto = false, pops = [];
// Best scores live on this device only: { song: { level: { s: score, a: accuracy, c: best combo, r: rank } } }
const BEST = 'infall-best'; let bests = {}; try { bests = JSON.parse(localStorage.getItem(BEST) || '{}') || {}; } catch { /* storage blocked */ }
const bestOf = (t, d) => (Object.hasOwn(bests, t) ? bests[t]?.[d] : null) || null, num = (n) => n.toLocaleString('en-US');
const accuracy = (r) => (r.total ? (r.perfect + r.great * 0.7 + r.good * 0.4) / r.total : 0), gradeOf = (a) => (a >= 0.92 ? 'S' : a >= 0.82 ? 'A' : a >= 0.68 ? 'B' : a >= 0.45 ? 'C' : 'F');
const topScore = (n) => { let s = 0; for (let i = 1; i <= n; i++) s += 100 + Math.min(i, 50); return s; }; // the most that many cubes can give
/** Keeps a finished run if it beats the old one. Only whole songs count, and never a score the chart could not give. */
function keepBest(r, grade) { if (!r.whole || auto || !r.total || r.perfect + r.great + r.good > r.total || r.score > topScore(r.total)) return null; const old = bestOf(r.track, r.diff), won = r.score > (old?.s || 0);
  if (won) { bests[r.track] = { ...(Object.hasOwn(bests, r.track) ? bests[r.track] : {}), [r.diff]: { s: r.score, a: Math.round(accuracy(r) * 1000) / 10, c: r.best, r: grade } }; try { localStorage.setItem(BEST, JSON.stringify(bests)); } catch { /* storage blocked */ } } return { old, won }; }
// Play history, newest last, on this device only. The names of a player's own files are never written down.
const LOG = 'infall-plays', KEEP = 300; let plays = []; try { const a = JSON.parse(localStorage.getItem(LOG) || '[]'); if (Array.isArray(a)) plays = a.filter((p) => p && typeof p === 'object').slice(-KEEP); } catch { /* storage blocked */ }
function note(r, grade) { if (!r || r.logged || auto || !(r.whole || r.live)) return; r.logged = true; const at = r.total ? Math.min(100, Math.round(((r.perfect + r.great + r.good + r.miss) / r.total) * 100)) : 0; plays.push({ t: Date.now(), song: r.live ? 'tab' : SONGS.some((g) => g.id === r.track) ? r.track : 'own', d: r.diff, s: r.score, a: Math.round(accuracy(r) * 100), c: r.best, m: r.miss, r: grade || '', at: grade ? 100 : at, with: camOn ? 'hands' : mouseOnly ? 'mouse' : 'touch' }); plays = plays.slice(-KEEP); try { localStorage.setItem(LOG, JSON.stringify(plays)); } catch { /* storage blocked */ } playSay(); }
/** What a tester can choose to send back: plain text, nothing personal in it. */
function report() { const name = (id) => SONGS.find((g) => g.id === id)?.name || (id === 'tab' ? 'Browser tab' : 'Own song'), done = plays.filter((p) => p.at === 100).length, days = new Set(plays.map((p) => new Date(p.t).toDateString())).size;
  return [`INFALL playtest report (${VERSION})`, `Screen ${screen.width}x${screen.height} at ${devicePixelRatio}x, graphics ${cfg.gfx === 'auto' ? `auto, ${NAMES[tierNow] || ''}` : NAMES[cfg.gfx]}${found?.fps ? `, test ran at ${found.fps} fps` : ''}`, navigator.userAgent, `${plays.length} plays, ${done} finished, ${new Set(plays.map((p) => p.song)).size} different songs, on ${days} day${days === 1 ? '' : 's'}`, '', ...plays.slice(-60).map((p) => `${new Date(p.t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}  ${name(p.song)}, ${p.d}, ${p.with}: ${p.at === 100 ? `${p.r}, ${num(+p.s || 0)} points, ${p.a}%, ${p.m} missed` : `left at ${p.at}%`}`)].join('\n'); }
function playSay() { const n = plays.length; $('plays').textContent = n ? `${num(n)} play${n === 1 ? '' : 's'} saved on this device. Nothing is sent unless you share it.` : 'Your plays will be saved here, on this device only.'; $('sendPlays').disabled = $('wipe').disabled = !n; }
const WORDS = { S: 'The song knows your name now', A: 'The horizon bent for you', B: 'Deeper every time', C: 'Breathe. Go again', F: 'Let go, and fall again' };
/** Different shipped songs played to the end, on any level. Three of them open the remix, and it stays open. */
const doneSongs = () => new Set([...Object.keys(bests), ...plays.filter((p) => p.at === 100).map((p) => p.song)].filter((id) => SONGS.some((g) => g.id === id && !g.need)));
let opened = false; try { opened = localStorage.getItem('infall-remix') === '1'; } catch { /* storage blocked */ }
const isOpen = (g) => !g?.need || opened || (doneSongs().size >= g.need && (opened = true, save1(), true)); function save1() { try { localStorage.setItem('infall-remix', '1'); } catch { /* storage blocked */ } }
function begin(from = 0, back = 'menu') {
  if (!song && !live) return; clearAll(); if (live) { live.ch = null; live.last = -9; } const notes = live ? [] : playable(diff).filter((n) => n.b >= from - 0.01);
  run = { notes: notes.map((n) => ({ ...n })), score: 0, combo: 0, best: 0, perfect: 0, great: 0, good: 0, miss: 0, back, total: notes.length, track, diff, live: !!live, whole: !live && !from && back === 'menu' };
  setMode('play'); const fresh = !live && !from && back === 'menu'; world.glory(0); start(from, fresh ? 2.2 : 1.6); if (fresh) awaken(2.1); hud();
}
function hud() { $('score').firstChild.data = run.score; $('combo').firstChild.data = run.combo;
  const r = !run.combo && run.miss ? 'F' : rankOf(run.combo), el = $('rank'); if (el.dataset.r !== r) { const up = 'FCBAS'.indexOf(r) > 'FCBAS'.indexOf(el.dataset.r || 'C'); el.dataset.r = el.textContent = r; world.glory(r === 'S' ? 1 : r === 'A' ? 0.4 : 0); el.classList.remove('up'); if (up) { void el.offsetWidth; el.classList.add('up'); } } }
// Rank follows the combo: F right after a miss, C from the next hit, B at 10, A at 25, S at 50. Short charts scale down so S is always reachable.
function rankOf(c) { const k = live ? 1 : Math.min(1, run.total / 60); return c >= Math.max(3, 50 * k) ? 'S' : c >= Math.max(2, 25 * k) ? 'A' : c >= Math.max(1, 10 * k) ? 'B' : 'C'; }
function pop(p, text, color) { const s = toScreen(p); pops.push({ x: s.x, y: s.y, text, color, t: 0 }); }
function cut(n, a, dt, rightWay) {
  n.done = true; const e = Math.abs(dt);
  if (!rightWay) { run.combo = 0; run.miss++; world.miss(); chop(false); pop(pos(n), 'WRONG WAY', '#ffb0b8'); drop(n); hud(); return; }
  const w = lv().win, k = e < w.perfect ? 'perfect' : e < w.great ? 'great' : 'good'; run[k]++; run.combo++; run.best = Math.max(run.best, run.combo);
  run.score += { perfect: 100, great: 70, good: 40 }[k] + Math.min(run.combo, 50); chop(true); split(n, a); drop(n);
  pop(pos(n), k.toUpperCase(), { perfect: '#ffffff', great: '#ffd9a0', good: '#d9b8c8' }[k]); if (cfg.buzz && navigator.vibrate) navigator.vibrate(12); hud();
}
function finish() {
  halt(); clearAll(); const r = run; if (r.back === 'edit') { setMode('edit'); return; }
  const was = opened, g = r.total ? gradeOf(accuracy(r)) : r.best ? rankOf(r.best) : 'F', k = keepBest(r, g), full = (note(r, g), true) && r.total && r.best === r.total;
  $('rk').textContent = g; $('rw').textContent = WORDS[g]; $('rn').textContent = num(r.score);
  $('rb').textContent = !k ? '' : k.won ? (k.old ? `New best, up ${num(r.score - k.old.s)}` : 'Your first best score') : r.score === k.old.s ? 'Level with your best' : `Best ${num(k.old.s)}, ${num(k.old.s - r.score)} away`; $('rb').classList.toggle('won', !!k?.won);
  $('rs').textContent = [r.total ? `${Math.round(accuracy(r) * 100)}% accuracy` : '', `${r.total ? (full ? 'every cube hit' : 'best combo ' + num(r.best)) : 'Best combo ' + num(r.best)}`, r.miss ? `${num(r.miss)} missed` : ''].filter(Boolean).join(', '); setMode('result'); refresh(); $('ru').hidden = $('goRemix').hidden = was || !opened;
}
$('goRemix').onclick = () => { go('play'); setMode('menu'); document.querySelector(`[data-s="${SONGS.findIndex((g) => g.need)}"]`).click(); };

// ---------------------------------------------------------------- touch
const fingers = new Map();
const segDist = (a, b, p) => { const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L)) : 0; return Math.hypot(a.x + dx * t - p.x, a.y + dy * t - p.y); };
const quant = (dx, dy) => (Math.round(Math.atan2(-dy, dx) / (Math.PI / 4)) + 8) % 8;
function slice(a, b) {
  const t = now(), dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy); if (len < 3) return; const R = cellPx() * 0.52; let hitN = null;
  for (const n of run.notes) { if (n.done || isTap(n)) continue; const dt = t - T(n); if (dt < -lv().win.good) break; if (Math.abs(dt) > lv().win.good) continue;
    if (segDist(a, b, toScreen(pos(n))) < R) { hitN = [n, dt]; break; } }
  if (!hitN) return; const [n, dt] = hitN, sa = Math.atan2(-dy, dx); cut(n, sa, dt, turnOff(sa, n) < Math.PI * lv().turn);
}
const turnOff = (sa, n) => { const off = Math.abs(sa - ang(n)) % (2 * Math.PI); return off > Math.PI ? 2 * Math.PI - off : off; };
function tap(p) {
  const t = now(), R = cellPx() * 0.72; let best = null, bd = 1e9;
  for (const n of run.notes) { if (n.done || !isTap(n)) continue; const dt = t - T(n); if (dt < -lv().win.good) break; if (dt > lv().win.good) continue; const s = toScreen(pos(n)), d = Math.hypot(s.x - p.x, s.y - p.y); if (d < R && d + Math.abs(dt) * 200 < bd) { bd = d + Math.abs(dt) * 200; best = [n, dt]; } }
  if (best) cut(best[0], 0, best[1], true);
}
const gl = $('gl');
gl.addEventListener('pointerdown', (e) => { try { gl.setPointerCapture(e.pointerId); } catch { /* synthetic */ } fingers.set(e.pointerId, { x0: e.clientX, y0: e.clientY, ref: { x: e.clientX, y: e.clientY }, t0: now(), trail: [{ x: e.clientX, y: e.clientY, t: performance.now() }] }); if (mode === 'play' && !auto) tap({ x: e.clientX, y: e.clientY }); });
gl.addEventListener('pointermove', (e) => {
  const f = fingers.get(e.pointerId); if (!f) return;
  for (const ev of (e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e])) {
    const p = { x: ev.clientX, y: ev.clientY }; f.trail.push({ ...p, t: performance.now() });
    // measure direction over a short stretch so finger jitter does not flip it
    if (Math.hypot(p.x - f.ref.x, p.y - f.ref.y) > Math.max(10, cellPx() * 0.16)) { if (mode === 'play' && !auto) slice(f.ref, p); f.ref = p; }
  }
});
function lift(e) {
  const f = fingers.get(e.pointerId); if (!f) return; fingers.delete(e.pointerId); if (mode !== 'edit' || e.type === 'pointercancel') return;
  const dx = e.clientX - f.x0, dy = e.clientY - f.y0, L = Math.hypot(dx, dy), swipe = L > cellPx() * 0.35;
  const cell = cellAt((f.x0 + e.clientX) / 2, (f.y0 + e.clientY) / 2); if (!cell) return;
  const snap = +$('snap').value, t1 = now(), raw = playing ? ((swipe && t1 - f.t0 < 0.35 ? (f.t0 + t1) / 2 : f.t0) - OFF) / BEAT : cursor;
  if (playing && !recording) return;
  const b = playing ? Math.round(raw / snap) * snap : cursor; place(b, cell, swipe ? quant(dx, dy) : TAP, !swipe && !playing);
}
gl.addEventListener('pointerup', lift); gl.addEventListener('pointercancel', lift);

// ---------------------------------------------------------------- camera blades
let camBusy = false, lag = 0.1, fitWas = ''; const blade = [null, null];
const camWin = () => lv().win.good + 0.07; // whole-arm swings are slower than a finger
/** How far off the arrow a swing may be: any way on Easy, anything but backwards on Normal. */
const camTurn = () => ({ easy: 1.01, normal: 0.75, hard: 0.58, insane: 0.48 }[diff] || 0.75);
const FIT = { look: 'The camera cannot see you yet. Face it, with some light on you.', back: 'Move back a little, until both shoulders and arms fit.', closer: 'Come a little closer.', hands: 'Raise both hands so the camera sees them.', ok: 'Both hands found. You are ready.' };
/** Hands arrive in shoulder widths from the chest; less than one each way covers the whole grid at any distance. */
function handPx(h) { const c = cellPx() * 2.5 * eye.gain, o = toScreen({ x: 0, y: 0, z: 0 }); return { x: o.x + h.x * c, y: o.y + (h.y - 0.4 / eye.gain) * c, dx: h.dx, dy: h.dy }; }
function onHands() {
  lag += (Math.min(0.4, Math.max(0.03, (performance.now() - eye.shot) / 1000)) - lag) * 0.15; if (eye.fit !== fitWas) { fitWas = eye.fit; if (mode === 'menu') refresh(); }
  hands.forEach((h, i) => {
    if (!h) { blade[i] = null; return; } const p = handPx(h), C = cellPx(), L = C * 2.2, o = blade[i], now2 = performance.now(), at = (k) => ({ x: p.x + p.dx * L * k, y: p.y + p.dy * L * k });
    const b = { x: p.x, y: p.y, tx: p.x + p.dx * L, ty: p.y + p.dy * L, trail: o?.trail || [], pts: [at(0.1), at(0.45), at(0.75), at(1)], past: o?.past || [] }; b.trail.push({ x: b.tx, y: b.ty, t: now2 }); b.past.push({ ...b.pts[2], t: now2 }); while (b.past.length > 2 && now2 - b.past[0].t > 170) b.past.shift();
    if (mode === 'play' && !auto && run) {
      const t = now() - lag, f = b.past[0], mx = b.pts[2].x - f.x, my = b.pts[2].y - f.y, swing = Math.hypot(mx, my) > C * 0.38, sa = Math.atan2(-my, mx), W2 = camWin();
      for (const n of run.notes) { if (n.done) continue; const dt = t - T(n); if (dt < -W2) break; if (dt > W2) continue; const s = toScreen(pos(n));
        if (isTap(n)) { if (dt > -lv().win.great && segDist(b, { x: b.tx, y: b.ty }, s) < C * 0.62) cut(n, 0, dt, true); continue; }
        // everything the blade swept since the last picture counts, so fast swings cannot jump over a cube. A swing the wrong way is ignored, not punished
        if (swing && (segDist(b, { x: b.tx, y: b.ty }, s) < C * 0.5 || (o && b.pts.some((q, k) => segDist(o.pts[k], q, s) < C * 0.6))) && turnOff(sa, n) < Math.PI * camTurn()) cut(n, sa, dt, true); }
    }
    blade[i] = b;
  });
}
async function setCam(v) {
  if (camBusy) return; if (!v) { camOn = false; stopCamera($('me')); $('me').hidden = true; $('me2').srcObject = null; world.lighten(false); busy = ''; refresh(); return; }
  camBusy = true; camOn = true; const was = busy; busy = 'Starting the camera and hand tracking'; refresh(); $('me').hidden = false; const ok = await startCamera($('me'), onHands); camBusy = false; camOn = ok; $('me').hidden = !ok; $('me2').srcObject = ok ? $('me').srcObject : null; if (ok) $('me2').play().catch(() => {}); world.lighten(ok); busy = ok ? (/^(Reading|Mapping)/.test(was) ? was : '') : eye.error; refresh();
}
$('cTouch').onclick = () => setCam(false); $('cCam').onclick = () => setCam(true); if (!navigator.mediaDevices?.getUserMedia) $('cCam').hidden = true;

// ---------------------------------------------------------------- charting
let recording = false; const undo = [];
const list = () => charts.mine;
function place(b, cell, d, toggle) {
  if (b < 0 || b >= END) return; undo.push(JSON.stringify(list())); if (undo.length > 200) undo.shift();
  const i = list().findIndex((n) => Math.abs(n.b - b) < 0.01 && n.c === cell.c && n.r === cell.r), old = i >= 0 ? list()[i] : null;
  if (old) { list().splice(i, 1); drop(old); }
  if (!(old && toggle)) { list().push({ b, c: cell.c, r: cell.r, d }); list().sort((x, y) => x.b - y.b); chop(true); }
  save(); say();
}
const say = () => { $('msg').textContent = mode === 'edit' ? `Bar ${Math.floor(cursor / 4) + 1}, beat ${(cursor % 4 + 1).toFixed(2).replace(/\.?0+$/, '')} · ${list().length} cubes. ${recording ? 'Swipe and tap along to the song.' : 'Swipe places a slash, tap places a tap. Tap a cube to remove it.'}` : ''; };
function seek(b) { cursor = Math.max(0, Math.min(END - 0.25, b)); say(); }
function stopEd() { if (playing) { const s = +$('snap').value; cursor = Math.max(0, Math.min(END - 1, Math.round((now() - OFF) / BEAT / s) * s)); } halt(); recording = false; edBtns(); say(); }
function edBtns() { $('ePlay').textContent = playing && !recording ? 'Pause' : 'Play'; $('eRec').textContent = recording ? 'Stop' : 'Record'; }
$('ePlay').onclick = () => { if (playing) stopEd(); else { start(cursor); edBtns(); } };
$('eRec').onclick = () => { if (playing) { stopEd(); } else { recording = true; start(cursor, 0.8); edBtns(); say(); } };
const step = (k) => { stopEd(); seek(cursor + k * +$('snap').value); };
$('ePrev').onclick = () => step(-1); $('eNext').onclick = () => step(1);
$('eUndo').onclick = () => { const u = undo.pop(); if (u) { clearAll(); charts.mine = JSON.parse(u); save(); say(); } };
$('eTest').onclick = () => { stopEd(); begin(Math.max(0, cursor), 'edit'); };
$('eBack').onclick = () => { stopEd(); setMode('menu'); };
$('eSave').onclick = () => { if (APP) { shell.share(JSON.stringify({ song: trackName, bpm: 60 / BEAT, offset: OFF, notes: charts.mine })); return; } const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ song: trackName, bpm: 60 / BEAT, offset: OFF, notes: charts.mine }, null, 1)], { type: 'application/json' })); a.download = 'infall-chart.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };
$('eLoad').onclick = () => $('file').click();
$('file').onchange = async (e) => {
  try { const j = JSON.parse(await e.target.files[0].text()); const ok = (a) => Array.isArray(a) ? a.filter((n) => [n.b, n.c, n.r, n.d].every(Number.isFinite) && n.b >= 0 && n.b < END && n.c >= 0 && n.c < COLS && n.r >= 0 && n.r < ROWS && n.d >= 0 && n.d <= TAP).sort((x, y) => x.b - y.b) : [];
    clearAll(); undo.push(JSON.stringify(charts.mine)); charts.mine = ok(j.notes); save(); say(); } catch { $('msg').textContent = 'That file is not a chart.'; } e.target.value = '';
};
let tlDrag = false; const tlSeek = (e) => { const r = tl.getBoundingClientRect(), s = +$('snap').value; if (playing) stopEd(); seek(Math.round((e.clientX - r.left) / r.width * END / s) * s); };
tl.addEventListener('pointerdown', (e) => { tlDrag = true; tl.setPointerCapture(e.pointerId); tlSeek(e); }); tl.addEventListener('pointermove', (e) => tlDrag && tlSeek(e)); tl.addEventListener('pointerup', () => { tlDrag = false; });
function drawTL() {
  const w = tl.clientWidth, h = tl.clientHeight; t2.setTransform(DPR, 0, 0, DPR, 0, 0); t2.clearRect(0, 0, w, h);
  for (let b = 0; b <= END; b += 4) { t2.fillStyle = b % 16 ? '#0a1a30' : '#1d4470'; t2.fillRect(b / END * w, 0, 1, h); }
  for (const n of list()) { t2.fillStyle = isTap(n) ? '#ffb13d' : '#8f7bff'; t2.fillRect(n.b / END * w - 1, 8 + (3 - n.c) * (h - 16) / 4, 3, (h - 16) / 4 - 3); }
  t2.fillStyle = '#fff'; t2.fillRect((now() - OFF) / BEAT / END * w - 1, 0, 3, h);
}

// ---------------------------------------------------------------- screens
function setMode(m) {
  mode = document.body.dataset.m = m; closeVol(); $('menu').hidden = m !== 'menu'; $('result').hidden = m !== 'result'; $('ed').hidden = m !== 'edit'; $('hud').hidden = $('quit').hidden = m !== 'play'; $('bar').hidden = m !== 'play' || !!live; $('msg').hidden = m !== 'edit';
  clearAll(); if (m === 'edit') edBtns(); refresh(); say(); resize(); if (m === 'menu' && $('menu').dataset.p === 'play') { wantPreview = true; preview(); }
}
const starColor = (v) => (v < 2 ? '#8fe9ff' : v < 3 ? '#a4f5a0' : v < 4.2 ? '#ffe27a' : v < 5.5 ? '#ffb08a' : '#ffa3dc');
function refresh() {
  document.querySelectorAll('[data-d]').forEach((b) => { b.classList.toggle('on', b.dataset.d === diff); b.disabled = !!live && b.dataset.d === 'mine';
    const v = live ? 0 : starsOf(playable(b.dataset.d), BEAT, LEVELS[b.dataset.d] || LEVELS.normal), el = b.querySelector('u'); el.textContent = v ? `★ ${v.toFixed(1)}` : live ? 'Live' : !song && b.dataset.d !== 'mine' ? '···' : 'Empty'; el.style.color = v ? starColor(v) : ''; if (b.dataset.d === diff) { $('stars').style.setProperty('--v', Math.min(1, v / 7)); $('stars').hidden = !v; $('stars').setAttribute('aria-label', `${v.toFixed(1)} stars`); } });
  document.querySelectorAll('[data-s]').forEach((b) => { const g = SONGS[b.dataset.s], p = bestOf(g.id, diff), u = b.lastElementChild; b.classList.toggle('on', track === g.id); u.innerHTML = p ? `<em class="gr" data-r="${'SABCF'.includes(p.r) ? p.r : 'C'}">${'SABCF'.includes(p.r) ? p.r : 'C'}</em><i>${num(+p.s || 0)}</i>` : `${g.time}<i>${g.tag || `${g.bpm} BPM`}</i>`; if (g.need) { const shut = !isOpen(g); b.classList.toggle('shut', shut); b.setAttribute('aria-disabled', shut); b.querySelector('b+i').textContent = shut ? `Finish any ${g.need} songs to open` : g.blurb; if (shut) u.innerHTML = `<span class="dots" aria-hidden="true">${Array.from({ length: g.need }, (_, k) => `<s class="${k < doneSongs().size ? 'on' : ''}"></s>`).join('')}</span><i>${doneSongs().size} of ${g.need} finished</i>`; } }); $('menu').classList.toggle('cam', camOn); $('me2').hidden = !camOn || camBusy;
  $('cTouch').classList.toggle('on', !camOn); $('cCam').classList.toggle('on', camOn); $('sTab').classList.toggle('on', !!live); refreshRows();
  const n = playable(diff).length, working = /^(Reading|Mapping)/.test(busy), ready = !working && !camBusy && (live || song); const custom = !live && !isOwn(), idx = live || custom ? -1 : SONGS.findIndex((x) => x.id === track); syncWorld(idx);
  { const a = `art/${live ? 'tab' : custom ? 'own' : SONGS[idx].art}.jpg`; if ($('dArt').getAttribute('src') !== a) $('dArt').src = a; } $('dName').textContent = live ? 'Browser tab' : trackName;
  $('dSub').textContent = live ? 'Mapped live as it plays' : diff === 'mine' ? (n ? `${n} cubes placed by you` : 'Your chart is empty') : `${song ? `${n} cubes, ` : ''}${SONGS[idx]?.tag || `${Math.round(60 / BEAT)} BPM`}${bestOf(track, diff) ? `, best ${num(+bestOf(track, diff).s || 0)}` : ''}`;
  const blank = diff === 'mine' && !n && !live; $('playT').textContent = working ? 'Mapping' : camBusy ? 'Starting' : !ready ? 'Loading' : blank ? 'Open the editor' : 'Proceed'; $('play').disabled = !ready || (!live && !n && !blank); bar(); $('edit').hidden = diff !== 'mine' || !n; $('edit').disabled = !ready || !!live;
  $('info').textContent = busy || (live ? 'Start the song in that tab, then press Proceed. The sound arrives about 3 seconds late on purpose.' : camOn && !camBusy ? FIT[eye.fit] : ''); document.body.dataset.fit = eye.fit; $('info').hidden = !$('info').textContent;
}
document.querySelectorAll('[data-s]').forEach((b) => { b.onclick = () => { if (!isOpen(SONGS[b.dataset.s])) { b.classList.remove('nudge'); void b.offsetWidth; b.classList.add('nudge'); return; } job++; busy = ''; wantPreview = true; ac.resume(); hush(); useOwn(+b.dataset.s); }; }); $('sFile').onclick = $('ask').onclick = () => { ac.resume(); $('song').click(); }; $('song').onchange = (e) => { useFile(e.target.files[0]); e.target.value = ''; }; $('sTab').onclick = useTab;
if (!navigator.mediaDevices?.getDisplayMedia || matchMedia('(pointer: coarse) and (hover: none)').matches) $('sTab').hidden = true;
addEventListener('dragover', (e) => { e.preventDefault(); if (mode === 'menu') $('drop').hidden = false; }); addEventListener('dragleave', (e) => { if (!e.relatedTarget) $('drop').hidden = true; });
addEventListener('drop', (e) => { e.preventDefault(); $('drop').hidden = true; if (mode === 'menu') useFile([...e.dataTransfer.files].find((f) => /^(audio|video)\//.test(f.type) || /\.(mp3|wav|m4a|ogg|flac)$/i.test(f.name))); });
document.querySelectorAll('[data-d]').forEach((b) => { b.onclick = () => { diff = b.dataset.d; undo.length = 0; refresh(); }; });
$('play').onclick = () => { if (diff === 'mine' && !charts.mine.length && !live) $('edit').click(); else sideways(() => begin(0)); }; $('again').onclick = () => begin(0); $('back').onclick = () => { go('play'); setMode('menu'); };
// Full screen and sideways. Browsers only allow full screen from a tap, so it rides on the first one.
const upright = matchMedia('(orientation: portrait)'), phone = matchMedia('(pointer: coarse) and (hover: none)'); let gateThen = null, uprightOk = false;
async function full() {
  const d = document.documentElement; if (!document.fullscreenElement && !document.webkitFullscreenElement) try { await (d.requestFullscreen ? d.requestFullscreen({ navigationUI: 'hide' }) : d.webkitRequestFullscreen?.()); } catch { /* not allowed here */ }
  if (phone.matches) try { await screen.orientation.lock('landscape'); await new Promise((r) => setTimeout(r, 300)); } catch { /* iPhone: the player turns it */ }
}
function gate(then) { gateThen = then; $('gate').hidden = false; gateSay(); }
function gateSay() { const up = upright.matches; $('gate').classList.toggle('ok', !up); $('gateT').textContent = up ? 'Rotate your phone' : 'Tap to fall in'; $('gateS').textContent = up ? 'INFALL is played sideways' : 'Sound on. It looks best full screen.'; }
function pass() { const f = gateThen; gateThen = null; $('gate').hidden = true; resize(); f?.(); }
upright.addEventListener('change', () => { if (gateThen) gateSay(); });
$('gate').onclick = async (e) => { ac.resume(); if (e.target.id === 'gateNo') { uprightOk = true; pass(); return; } await full(); if (!upright.matches) pass(); };
function sideways(then) { if (APP) { then(); return; } full(); if (phone.matches && upright.matches && !uprightOk) gate(then); else then(); }
if (phone.matches && !APP) { gate(null); gateThen = () => {}; if (/iPhone/.test(navigator.userAgent) && !navigator.standalone) $('gateI').hidden = false; }
let theme = '', mine = 'after', look = '', turnT = 0; try { const v = localStorage.getItem('infall-world2'); if (['space', 'dream', 'after'].includes(v)) mine = v; } catch { /* storage blocked */ }
/** A song always gets the same colours: its name and tempo pick the hue. */
const hueOf = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return ((h >>> 0) % 3600) / 3600; };
/** Every shipped song owns its world. For your own songs, you choose. */
let part = 0, snapped = false;
/** Sand runs down with the song. Some songs end with something breaking. */
function ending(t) {
  const g = !live && SONGS.find((x) => x.id === track), P = g?.path, a = P ? P[part].at : 0, b = P ? P[part + 1]?.at ?? song.duration : g?.finale ? g.finale - 0.6 : song?.duration || 1; world.run(Math.min(1, Math.max(0, (t - a) / (b - a))) * (P ? 0.8 : 1)); if (!g?.finale || run.back === 'edit') { world.finale(null); return; }
  world.finale(t - g.finale); if (t < g.finale) snapped = false; else if (!snapped) { snapped = true; if (t - g.finale < 0.5) shatter(); }
}
/** Wood cracking, then glass: a dry snap, a bright spray, and a handful of ringing pieces that keep falling. */
function shatter() {
  const t = ac.currentTime, puff = (type, f, q, v, at, len) => { const s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = nb; s.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.setValueAtTime(0.0001, t + at); g.gain.linearRampToValueAtTime(v, t + at + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, t + at + len); s.connect(b).connect(g).connect(vol.hits); s.start(t + at, Math.random()); s.stop(t + at + len + 0.02); };
  puff('bandpass', 420, 1.1, 1.1, 0, 0.14); puff('bandpass', 950, 2, 0.7, 0.035, 0.09); puff('highpass', 4200, 0.7, 0.5, 0.01, 0.5); puff('highpass', 7000, 0.7, 0.22, 0.12, 1.1); puff('bandpass', 2600, 0.5, 0.10, 0.5, 3.4);
  for (let i = 0; i < 26; i++) { const o = ac.createOscillator(), g = ac.createGain(), at = i < 9 ? Math.random() * 0.06 : 0.1 + Math.random() ** 1.6 * 2.2, v = (i < 9 ? 0.085 : 0.04) * (1 - at * 0.3); o.frequency.value = 1900 + Math.random() * 5200; g.gain.setValueAtTime(0.0001, t + at); g.gain.linearRampToValueAtTime(v, t + at + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + at + 0.12 + Math.random() * 0.5); o.connect(g).connect(vol.hits); o.start(t + at); o.stop(t + at + 0.7); }
  if (cfg.buzz && navigator.vibrate) navigator.vibrate([30, 40, 60]);
}
/** The remix: swaps the world at each landing, while the screen is dark. */
function follow(t) {
  const P = !live && SONGS.find((g) => g.id === track)?.path; if (!P) { world.fall(null); return; } let i = 0; while (i + 1 < P.length && t >= P[i + 1].at) i++;
  if (i !== part) { part = i; clearTimeout(turnT); document.body.classList.remove('turning'); document.documentElement.style.setProperty('--h', Math.round(P[i].hue * 360)); world.setTale(P[i].scene); look = `tale|${P[i].scene}`; if (!i) world.dip(); }
  const a = i ? t - P[i].at : 9, b = i + 1 < P.length ? t - P[i + 1].at : -9; world.fall(a < 1.5 ? a : b);
}
function syncWorld(idx) {
  if (mode === 'menu') { part = 0; world.fall(null); world.finale(null); world.run(0.4); } const own = isOwn() ? SONGS[idx] : null, g = own?.path ? { ...own, ...own.path[part] } : own, t = g ? g.world : mine, m = g ? g.mood : t === 'dream' ? (live ? 3 : 2) : 1, hue = live ? 0.74 : g?.hue ?? hueOf(`${trackName}|${Math.round(60 / BEAT)}`), key = `${t}|${t === 'tale' ? g.scene : t === 'after' ? (live ? 'tab' : hue) : m}`; $('worlds').hidden = !!g; document.querySelectorAll('button[data-w]').forEach((b) => { b.classList.toggle('on', b.dataset.w === t); b.setAttribute('aria-pressed', b.dataset.w === t); });
  if (key === look || boot) return; const first = !theme, swap = () => { const h = document.documentElement; h.dataset.w = t === 'tale' ? 'after' : t; h.style.setProperty('--h', Math.round(hue * 360)); world.setTheme(t); if (t === 'tale') world.setTale(g.scene); else if (t === 'after') world.setHue(hue, live ? 0.03 : 0); else world.setMood(m, true); }; clearTimeout(turnT); theme = t; look = key; if (first) swap(); else { document.body.classList.add('turning'); turnT = setTimeout(() => { swap(); world.dip(); document.body.classList.remove('turning'); }, 190); }
}
document.querySelectorAll('button[data-w]').forEach((b) => { b.onclick = () => { mine = b.dataset.w; try { localStorage.setItem('infall-world2', mine); } catch { /* storage blocked */ } refresh(); }; });
// ---------------------------------------------------------------- loading: test the device, then pick the graphics
// Flies through the heaviest worlds at full settings, times every frame, picks a level and checks the choice before handing over.
const LEVEL = Object.keys(TIERS), NAMES = { ultra: 'Ultra', high: 'High', medium: 'Medium', low: 'Low' }, MARK = `1|${Math.round(Math.max(screen.width, screen.height) * (devicePixelRatio || 1))}`;
const LINES = ['Breathe in', 'The horizon is bending', 'Colour is learning your name', 'Gravity is only a rhythm', 'Every door opens inward', 'The sun is listening', 'Let the floor dissolve', 'You are already falling'];
const TOUR = ['bundle', 'ladyblue', 'decision']; let boot = null, bootReady = false, found = null, tierNow = '';
const recall = () => { try { const o = JSON.parse(localStorage.getItem('infall-device') || 'null'); return o && o.mark === MARK && TIERS[o.tier] && Date.now() - o.at < 30 * 864e5 ? o : null; } catch { return null; } };
const store = (o) => { found = { ...o, mark: MARK, at: Date.now() }; try { localStorage.setItem('infall-device', JSON.stringify(found)); } catch { /* storage blocked */ } };
const wantTier = () => (TIERS[cfg.gfx] ? cfg.gfx : found?.tier || (phone.matches ? 'medium' : 'high')); function useTier(t) { tierNow = t; world.setTier(t); }
world.onSlow = () => { if (cfg.gfx !== 'auto') return true; const i = LEVEL.indexOf(tierNow); if (i >= LEVEL.length - 1) return false; store({ ...found, tier: LEVEL[i + 1] }); useTier(found.tier); gfxSay(); return true; };
function gfxSay() { document.querySelectorAll('[data-g]').forEach((b) => { const on = b.dataset.g === cfg.gfx; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); $('gfxNow').textContent = cfg.gfx === 'auto' ? `Auto picked ${NAMES[tierNow] || 'High'} for this device, and steps down if it struggles.` : `Always ${NAMES[cfg.gfx]}, even if it stutters.`; }
/** Opening: the studio logo, the safety warning, then headphones. Songs load behind them, but the game draws nothing until they are done. */
function opening() {
  if (new URLSearchParams(location.search).has('hq')) { startBoot(); return; } const s = $('splash'); boot = () => {}; document.body.classList.add('booting'); s.hidden = false; let gone = false;
  const on = () => { if (gone) return; gone = true; warnFirst(); s.classList.add('bye'); setTimeout(() => { s.hidden = true; }, 600); }; s.onclick = on; const key = (e) => { if (!gone && !e.repeat) { e.preventDefault(); on(); } removeEventListener('keydown', key); }; addEventListener('keydown', key); setTimeout(on, 3400);
}
/** One soft note in each ear, so you can hear that left is left. */
function ears() {
  const c = $('phones'), t = ac.currentTime + 0.5; let gone = false; c.hidden = false; $('phonesGo').focus({ preventScroll: true });
  const on = () => { if (gone) return; gone = true; startBoot(); c.classList.add('bye'); setTimeout(() => { c.hidden = true; }, 500); }; $('phonesGo').onclick = on; setTimeout(on, 6500);
  [[-1, 392, 0], [1, 587.33, 0.9]].forEach(([side, hz, at]) => { const o = ac.createOscillator(), h = ac.createOscillator(), hg = ac.createGain(), g = ac.createGain(), p = ac.createStereoPanner?.(); o.frequency.value = hz; h.frequency.value = hz * 2.01; hg.gain.value = 0.2; g.gain.setValueAtTime(0.0001, t + at); g.gain.linearRampToValueAtTime(0.16, t + at + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + at + 1.5); o.connect(g); h.connect(hg).connect(g); if (p) { p.pan.value = side; g.connect(p).connect(vol.hits); } else g.connect(vol.hits); for (const x of [o, h]) { x.start(t + at); x.stop(t + at + 1.6); } });
}
function warnFirst() {
  const w = $('warn'); w.hidden = false;
  const ok = (calmly) => { ac.resume(); w.hidden = true; if (calmly) setCfg({ calm: true }); ears(); }; $('warnGo').onclick = () => ok(false); $('warnCalm').onclick = () => ok(true); $('warnGo').focus({ preventScroll: true });
}
function startBoot(again = false) {
  const hq = new URLSearchParams(location.search).has('hq'), known = again ? null : recall(), test = cfg.gfx === 'auto' && !known; if (known) found = known;
  if (hq) { cfg.gfx = 'ultra'; useTier('ultra'); $('boot').hidden = true; document.body.classList.remove('booting'); setTimeout(() => world.warm(), 400); return; }
  hush(); const el = $('boot'), t0 = performance.now(), spec = new Float32Array(32), ms = [], tries = []; let bar = 0, clock = 0, warm = again, step = -1, left = 0, skip = 0, worst = 0, ended = 0, line = -1;
  el.hidden = false; document.body.classList.add('booting'); el.classList.remove('bye'); $('bootT').textContent = ''; $('bootS').textContent = test ? 'Tuning to your device' : 'Falling in';
  const gl = $('gl').getContext('webgl2'), dot = new Uint8Array(4), probe = () => gl?.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, dot);
  const mid = () => { const a = [...ms].sort((x, y) => x - y); return a[a.length >> 1] || 16; };
  const scene = (id) => { world.setTheme('tale'); world.setTale(id); ms.length = 0; left = 0.5; skip = 4; };
  const end = (fps) => { if (ended) return; ended = performance.now(); $('bootL').textContent = ''; if (test) { store({ tier: tierNow, fps }); $('bootT').textContent = `${NAMES[tierNow]} graphics · ${fps} fps`; } };
  const judge = (m) => { const last = tries.at(-1), i = LEVEL.indexOf(tierNow), fps = Math.min(240, Math.round(1000 / m)); tries.push({ t: tierNow, m });
    if (last && m > last.m * 0.9 && last.m < 45) { useTier(LEVEL[Math.max(1, LEVEL.indexOf(last.t))]); return end(fps); } // fewer pixels changed nothing: the screen itself is capped, as in battery saver
    if (m <= 19 || i === LEVEL.length - 1) return end(fps);
    useTier(LEVEL[Math.min(LEVEL.length - 1, Math.max(i + 1, m > 42 ? 3 : m > 27 ? 2 : 1))]); scene(TOUR[tries.length % 3]); };
  useTier(test ? 'ultra' : wantTier()); scene(TOUR[0]); if (!again) world.warm().then(() => { warm = true; });
  boot = (dt) => {
    clock += dt; const k = Math.exp(-((clock * 2) % 1) * 5), f = { bass: 0.45 + 0.4 * k, mid: 0.5, treble: 0.4, kick: k * 0.7 }; for (let i = 0; i < 32; i++) spec[i] = 0.25 + 0.35 * k * (1 - i / 40); world.loud(0.95); world.frame(dt, f, 1, spec, false); if (test && !ended) probe(); // wait for the graphics chip, so the clock sees finished frames and not just requested ones
    const n = (Math.floor(clock / 1.3) + (again ? 3 : 0)) % LINES.length; if (n !== line && !ended) { line = n; $('bootL').textContent = LINES[n]; }
    { const p = (clock / 1.3) % 1, o = Math.min(1, p / 0.25, (1 - p) / 0.2), l = $('bootL'); l.style.opacity = o; l.style.transform = `scale(${0.94 + p * 0.12})`; l.style.filter = o < 1 && !reduce ? `blur(${(1 - o) * 6}px)` : ''; } // each line surfaces, hangs there and dissolves
    if (bootReady && warm && !ended) {
      if (!test) { if (clock > 0.7) end(); }
      else if (step < 0) { step = 0; scene(TOUR[0]); }
      else if (skip > 0) skip--;
      else { ms.push(dt * 1000); left -= dt; if (left <= 0 && ms.length >= 4) { if (tries.length) judge(mid()); else if (mid() > 70) { useTier('low'); end(Math.round(1000 / mid())); } /* far too slow: no need to try the rest */ else { worst = Math.max(worst, mid()); if (++step < TOUR.length) scene(TOUR[step]); else judge(worst); } } }
      if (performance.now() - t0 > 20000) { if (test && mid() > 30) useTier('low'); end(Math.round(1000 / mid())); }
    } else if (!ended && performance.now() - t0 > 15000) bootReady = warm = true;
    const goal = ended ? 1 : 0.35 * (bootReady ? 1 : got.horizon || 0) + (warm ? 0.1 : 0) + (test ? 0.5 * Math.min(1, (Math.max(0, step) + tries.length) / 4) : 0.4); bar += Math.max(0, goal - bar) * (1 - Math.exp(-dt * (ended ? 14 : 5))); $('bootB').style.transform = `scaleX(${bar})`; $('bootP').setAttribute('aria-valuenow', Math.round(bar * 100));
    if (ended && performance.now() - ended > (test ? 1200 : 250)) { boot = null; if (!test) useTier(wantTier()); look = theme = ''; refresh(); world.dip(); gfxSay(); document.body.classList.remove('booting'); el.classList.add('bye'); setTimeout(() => { el.hidden = true; }, 520); if (mode === 'menu' && $('menu').dataset.p === 'play') { wantPreview = true; preview(); } }
  };
  $('bootX').onclick = () => { bootReady = warm = true; end(Math.round(1000 / mid())); };
}
document.querySelectorAll('[data-g]').forEach((b) => { b.onclick = () => { setCfg({ gfx: b.dataset.g }); if (b.dataset.g === 'auto' && !found) startBoot(true); }; }); $('gfxTest').onclick = () => { setCfg({ gfx: 'auto' }); startBoot(true); };
// ---------------------------------------------------------------- settings
function applyCfg() {
  for (const k in vol) vol[k].gain.setTargetAtTime(loud(k), ac.currentTime, 0.02); if (reduce !== cfg.calm) { reduce = cfg.calm; world.setReduce(reduce); } if (!boot && tierNow !== wantTier()) useTier(wantTier()); gfxSay();
  document.querySelectorAll('[data-v-set]').forEach((el) => { const k = el.dataset.vSet; el.value = cfg[k]; el.style.setProperty('--p', `${cfg[k]}%`); el.setAttribute('aria-valuetext', `${cfg[k]}%`); const o = el.parentElement.querySelector('output'); if (o) o.textContent = `${cfg[k]}%`; });
  document.querySelectorAll('[data-t-set]').forEach((b) => { const [k, v] = b.dataset.tSet.split(':'), on = cfg[k] === (v === '1'); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  const quiet = cfg.mute || !cfg.master; document.body.classList.toggle('muted', quiet); document.querySelectorAll('.vol').forEach((b) => b.setAttribute('aria-label', quiet ? 'Volume, muted' : `Volume, ${cfg.master}%`)); document.querySelectorAll('.mute').forEach((b) => { b.textContent = cfg.mute ? 'Unmute' : 'Mute'; b.setAttribute('aria-pressed', cfg.mute); });
}
function setCfg(o) { Object.assign(cfg, o); applyCfg(); try { localStorage.setItem('infall-settings', JSON.stringify(cfg)); } catch { /* storage blocked */ } }
let volFrom = null, lastTick = 0;
function closeVol() { if (!volFrom) return; volFrom.setAttribute('aria-expanded', 'false'); volFrom = null; $('volBox').hidden = true; }
document.querySelectorAll('.vol').forEach((b) => { b.onclick = () => { ac.resume(); if (volFrom === b) { closeVol(); return; } closeVol(); const r = b.getBoundingClientRect(), x = $('volBox'), low = r.top > innerHeight / 2; volFrom = b; b.setAttribute('aria-expanded', 'true'); x.hidden = false; const w = x.offsetWidth, h = x.offsetHeight; x.style.left = `${Math.max(10, Math.min(innerWidth - w - 10, r.left + r.width / 2 - w / 2))}px`; x.style.top = `${low ? r.top - h - 8 : r.bottom + 8}px`; }; });
addEventListener('pointerdown', (e) => { if (volFrom && !$('volBox').contains(e.target) && !e.target.closest('.vol')) closeVol(); }, true);
document.querySelectorAll('.mute').forEach((b) => { b.onclick = () => { ac.resume(); setCfg({ mute: !cfg.mute }); }; });
document.querySelectorAll('[data-v-set]').forEach((el) => { el.oninput = () => { const k = el.dataset.vSet; ac.resume(); setCfg({ [k]: +el.value, ...(k === 'master' ? { mute: false } : {}) });
  if (mode !== 'menu' || $('menu').dataset.p !== 'set') return; if (k === 'music' && !pv) preview(); else if (k === 'hum') hush(); else if (k === 'hits' && performance.now() - lastTick > 160) { lastTick = performance.now(); chop(true); } }; }); // hear what you are changing
document.querySelectorAll('[data-t-set]').forEach((b) => { b.onclick = () => { const [k, v] = b.dataset.tSet.split(':'); setCfg({ [k]: v === '1' }); if (k === 'buzz' && v === '1') navigator.vibrate?.(30); }; });
if (!navigator.vibrate || !matchMedia('(any-pointer: coarse)').matches) $('buzzRow').hidden = true;
$('sendPlays').onclick = async () => { const text = report(), b = $('sendPlays'), say = (m) => { b.textContent = m; setTimeout(() => { b.textContent = 'Share my play report'; }, 2200); };
  if (APP) { shell.share(text); return; }
  if (phone.matches && navigator.share) { try { await navigator.share({ title: 'INFALL play report', text }); return; } catch (e) { if (e.name === 'AbortError') return; } } try { await navigator.clipboard.writeText(text); say('Copied. Paste it in a chat'); } catch { say('Could not copy here'); } };
let sure = 0; $('wipe').onclick = () => { const b = $('wipe'); if (Date.now() - sure > 4000) { sure = Date.now(); b.textContent = 'Tap again to delete'; setTimeout(() => { b.textContent = 'Delete scores'; }, 4000); return; } sure = 0; plays = []; bests = {}; try { localStorage.removeItem(LOG); localStorage.removeItem(BEST); } catch { /* storage blocked */ } b.textContent = 'Deleted'; playSay(); refresh(); };
playSay(); $('setReset').onclick = () => { hush(); setCfg({ ...DEFAULTS }); };
addEventListener('keydown', (e) => { if (e.key.toLowerCase() === 'm' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && e.target.tagName !== 'SELECT') setCfg({ mute: !cfg.mute }); }); applyCfg(); document.body.dataset.m = mode; document.body.dataset.p = 'home';
function go(p) { const was = $('menu').dataset.p, chart = p === 'chart'; if (chart) { diff = 'mine'; p = 'play'; } else if (p === 'play' && diff === 'mine' && !charts.mine.length) diff = 'easy'; if (p !== 'play') { hush(); wantPreview = false; } $('menu').dataset.p = document.body.dataset.p = p; $('menu').scrollTop = 0; closeVol(); if (mode === 'menu') refresh(); if (p === 'play' && was !== 'play') { wantPreview = true; ac.resume(); preview(); } }
document.querySelectorAll('[data-go]').forEach((b) => { b.onclick = () => { if (b.classList.contains('door')) full(); go(b.dataset.go); }; });
addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (volFrom) { const b = volFrom; closeVol(); b.focus(); } else if (mode === 'menu') go('home'); } }); $('edit').onclick = () => { hush(); ac.resume(); diff = 'mine'; cursor = 0; setMode('edit'); };
$('quit').onclick = () => { if (live) { finish(); return; } const b = run.back; note(run, ''); halt(); setMode(b); };
addEventListener('keydown', (e) => { if (mode !== 'edit' || e.target.tagName === 'SELECT') return; if (e.code === 'Space') { e.preventDefault(); $('ePlay').click(); } else if (e.key === 'ArrowRight') step(1); else if (e.key === 'ArrowLeft') step(-1); else if (e.key === 'z' && (e.ctrlKey || e.metaKey)) $('eUndo').click(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && playing && !live) { if (mode === 'play') $('quit').click(); else stopEd(); } else if (document.hidden) hush(); else if (wantPreview && mode === 'menu') preview(); });

// ---------------------------------------------------------------- loop
let last = performance.now(), idle = 0;
function tick(ts) {
  const dt = Math.min(0.2, (ts - last) / 1000); last = ts; const t = now(), beat = (t - OFF) / BEAT; if (mode === 'play' && live) scoutLive();
  if (mode === 'play' || mode === 'edit') {
    const notes = mode === 'play' ? run.notes : list();
    for (const n of notes) {
      const left = T(n) - t; if (left > lv().ahead) break;
      if (!n.done && left > (mode === 'edit' ? -0.02 : -(camOn ? camWin() + lag + 0.05 : lv().win.good) - 0.02)) show(n, left); else drop(n);
      if (mode === 'play' && !n.done) { if (auto && left <= 0) cut(n, ang(n), t - T(n), true); else if (left < -(camOn ? camWin() + lag + 0.05 : lv().win.good)) { n.done = true; run.miss++; run.combo = 0; world.miss(); pop(pos(n), 'MISS', '#ff9aa8'); drop(n); hud(); } }
    }
    if (mode === 'edit' && playing && !recording) for (const n of notes) { const p = T(n); if (p > lastT && p <= t) chop(true); }
    if (mode === 'play') { follow(t); ending(t); }
    if (mode === 'play' && ((!live && t > Math.min(OFF + END * BEAT + 0.6, song.duration + 0.3)) || (run.back === 'edit' && run.notes.every((n) => n.done) && run.total))) finish();
    if (mode === 'edit') { if (playing) { cursor = Math.min(END - 0.25, Math.max(0, beat)); if (beat >= END) stopEd(); say(); } drawTL(); }
  }
  lastT = t; if (mode === 'edit') for (const n of [...shown.keys()]) if (T(n) - t > lv().ahead) drop(n); if (mode === 'play' && !live) $('bar').style.transform = `scaleX(${Math.min(1, Math.max(0, t / song.duration))})`;
  for (let i = bits.length - 1; i >= 0; i--) { const b = bits[i]; b.t += dt; b.v.y -= 9 * dt; b.g.position.addScaledVector(b.v, dt); b.g.rotation.z += b.w * dt * 0.5; b.g.rotation.x += b.w * dt * 0.6; b.g.scale.setScalar(0.94 * Math.max(0.02, 1 - Math.pow(b.t / 0.4, 1.4))); if (b.t > 0.4) { scene.remove(b.g); bits.splice(i, 1); } }
  idle += dt; if (mode === 'menu' && !boot && phone.matches && idle < 0.028) { requestAnimationFrame(tick); return; } // half speed behind the menu keeps phones cool
  const ft = Math.min(0.2, idle); idle = 0; if (boot) { boot(ft); requestAnimationFrame(tick); return; } world.loud(live ? 0.8 : playing ? loudAt(t) : 0.8); world.frame(ft, ear.update(ft, playing || !!pv), mode === 'menu' ? (theme === 'dream' ? 0 : 0.42) : mode === 'result' ? 0.45 : 1, ear.spec, mode === 'menu'); calm(mode === 'menu' && !pv && !document.hidden); drawFx(dt); requestAnimationFrame(tick);
}
let lastT = 0; const ghosts = [];
function drawFx(dt) {
  g2.clearRect(0, 0, W, H); const tn = performance.now(); g2.lineCap = 'round';
  g2.globalCompositeOperation = 'lighter';
  for (const f of fingers.values()) { while (f.trail.length && tn - f.trail[0].t > 150) f.trail.shift();
    for (const [w, c] of [[34, '110,80,255,.12'], [17, '140,120,255,.3'], [5, '235,247,255,1']]) for (let i = 1; i < f.trail.length; i++) { const k = i / f.trail.length; g2.strokeStyle = `rgba(${c})`; g2.lineWidth = w * k; g2.beginPath(); g2.moveTo(f.trail[i - 1].x, f.trail[i - 1].y); g2.lineTo(f.trail[i].x, f.trail[i].y); g2.stroke(); } }
  if (camOn) blade.forEach((b, i) => { if (!b) return; const c = i ? '255,160,60' : '130,110,255'; while (b.trail.length && tn - b.trail[0].t > 140) b.trail.shift();
    if (b.trail.length > 1) { g2.fillStyle = `rgba(${c},.16)`; g2.beginPath(); g2.moveTo(b.x, b.y); b.trail.forEach((p) => g2.lineTo(p.x, p.y)); g2.fill(); }
    for (const [w, k] of [[30, `${c},.14`], [15, `${c},.4`], [5, '245,250,255,1']]) { g2.strokeStyle = `rgba(${k})`; g2.lineWidth = w; g2.beginPath(); g2.moveTo(b.x, b.y); g2.lineTo(b.tx, b.ty); g2.stroke(); } });
  g2.globalCompositeOperation = 'source-over'; if (camOn) for (const b of blade) if (b) { g2.fillStyle = '#f4f8ff'; g2.beginPath(); g2.arc(b.x, b.y, 9, 0, 7); g2.fill(); }
  if (camOn && mode === 'play' && eye.fit !== 'ok') { g2.textAlign = 'center'; g2.fillStyle = '#eaf4ff'; g2.font = '700 22px ' + UIF; g2.lineWidth = 6; g2.strokeStyle = 'rgba(8,3,20,.8)'; g2.strokeText(FIT[eye.fit], W / 2, H - 170); g2.fillText(FIT[eye.fit], W / 2, H - 170); }
  g2.textAlign = 'center'; pops = pops.filter((p) => (p.t += dt) < 0.55);
  for (const p of pops) { g2.globalAlpha = Math.min(1, 1.7 * (1 - p.t / 0.55)); g2.font = `700 ${Math.max(18, Math.min(28, W * 0.03))}px ${UIF}`; const y = p.y - 34 - (reduce ? 0 : p.t * 40); g2.lineJoin = 'round'; g2.lineWidth = 6; g2.strokeStyle = 'rgba(8,3,20,.8)'; g2.strokeText(p.text, p.x, y); g2.fillStyle = p.color; g2.fillText(p.text, p.x, y); } g2.globalAlpha = 1;
}
/** The phone's back button. Says true when the game used it, false when the app should step back instead. */
window.infallBack = () => { if (boot) return false; if (!$('volBox').hidden) { closeVol(); return true; } if (mode === 'play') { $('quit').click(); return true; } if (mode === 'result') { $('back').click(); return true; } if (mode === 'edit') { $('eBack').click(); return true; } if ($('menu').dataset.p !== 'home') { go('home'); return true; } return false; };
window.__kk = { get lag() { return lag; }, set cam(v) { camOn = v; }, cfg, vol, ac, go, SONGS, get theme() { return theme; }, get pv() { return pv; }, hands, eye, onHands, blade, handPx, useOwn, useFile, isTap, T, shown, world, charts, now, toScreen, pos, cellPx, get run() { return run; }, get mode() { return mode; }, set auto(v) { auto = v; }, get song() { return song; }, get bpm() { return 60 / BEAT; }, get off() { return OFF; }, begin, seek, set diff(d) { diff = d; refresh(); } };
setMode('menu'); opening(); useOwn(0).finally(() => { bootReady = true; }).then(() => loadSong(SONGS[1]).catch(() => {})); requestAnimationFrame(tick);
