#!/usr/bin/env python3
"""The synth behind songs/horizon.mp3 (First Light): an original slow psychedelic rock piece, made from maths. Needs numpy, scipy, ffmpeg.
The grid is 124 BPM but the band plays half-time. The guitar line (A, H) must match hookA and hookB in song.js: the cubes follow it."""
import numpy as np, subprocess, pathlib
from scipy.signal import lfilter, fftconvolve, butter, sosfilt
SR = 44100; B = 60 / 124; S = B / 4; BARS = 32; N = int((BARS * 4 * B + 2.5) * SR); rng = np.random.default_rng(11); tt = np.arange(N) / SR
A = [74,0,0,77,0,0,76,0,72,0,0,74,0,0,69,0]; H = [81,0,0,79,0,0,77,0,76,0,0,77,0,0,74,72]
A2 = [69,0,0,72,0,0,74,0,76,0,0,74,0,0,72,0]; H2 = [77,0,0,76,0,0,74,0,72,0,0,74,0,0,69,67] # answers: same rhythm, other notes
hz = lambda m: 440 * 2 ** ((np.asarray(m, float) - 69) / 12)
sec = lambda b: 'intro' if b < 4 else 'A' if b < 12 else 'B' if b < 20 else 'break' if b < 24 else 'C' if b < 31 else 'end'
hook = lambda b: (H2 if b % 4 == 1 else H) if sec(b) in ('B', 'C') and b % 4 != 3 else A2 if b % 2 and sec(b) != 'intro' else A
flt = lambda x, f, kind, o=2: sosfilt(butter(o, f, kind, fs=SR, output='sos'), x, axis=0)
bus = lambda: np.zeros((N, 2))
def add(b, x, t, g=1.0, pan=0.0):
    i = int(round(t * SR)); x = x[:max(0, N - i)]; b[i:i+len(x), 0] += x*g*np.cos((pan+1)*np.pi/4)*1.414; b[i:i+len(x), 1] += x*g*np.sin((pan+1)*np.pi/4)*1.414
def ease(n, a, r): t = np.arange(n)/SR; return np.minimum(1, t/a) * np.minimum(1, t[::-1]/r)
# two bars to a chord: D minor 9, B-flat major 7, G minor 9, A suspended
CH = [([50, 57, 60, 64, 65], 38), ([53, 57, 58, 62, 65], 34), ([50, 55, 58, 62, 69], 31), ([52, 57, 62, 64, 69], 33)]
chord = lambda b: CH[0] if sec(b) in ('intro', 'end') else CH[(b // 2) % 4]
dr, gt, og, pd_, bs, fx = (bus() for _ in range(6))
# --- drums: soft, roomy, behind the beat
def tone(f0, f1, d, k, sweep=.03): t = np.arange(int(d*SR))/SR; return np.sin(2*np.pi*(f1*t + (f0-f1)*sweep*(1-np.exp(-t/sweep))))*np.exp(-t/k)*np.minimum(1, t/.002)
def hiss(d, lo, hi, k): n = int(d*SR); return flt(rng.standard_normal(n), [lo, hi], 'bandpass')*np.exp(-np.arange(n)/SR/k)
KICK, HEART = tone(110, 48, .4, .13), tone(62, 40, .4, .10); SN = tone(230, 178, .3, .07)*.7; SN = SN + hiss(.3, 900, 7500, .085)*.75
RIDE = hiss(.9, 5200, 13000, .28)*.5 + sum(np.sin(2*np.pi*f*np.arange(int(.9*SR))/SR) for f in (3170, 4230, 5310))*np.exp(-np.arange(int(.9*SR))/SR/.16)*.03; HAT = hiss(.08, 7000, 14000, .02); CR = hiss(3, 2500, 13000, .9)
TOM = [tone(f*1.5, f, .5, .17, .05) for f in (196, 147, 110, 82)]
for bar in range(BARS):
    t0, s = bar*4*B, sec(bar)
    if s in ('intro', 'break'):
        for h in (0, 2): add(dr, HEART, t0 + h*B, .75); add(dr, HEART, t0 + h*B + .62*B, .5)
        if bar % 4 == 3:
            for i, k in enumerate([0, 0, 1, 1, 2, 2, 3, 3]): add(dr, TOM[k], t0 + (2 + i*.25)*B, .3 + .04*i, -.6 + k*.4)
        continue
    if s == 'end': add(dr, KICK, t0, .8); add(dr, CR, t0, .28); continue
    for q, g in ((0, .85), (1.75, .4), (2.5, .5)) if bar % 2 else ((0, .85), (2.75, .45)): add(dr, KICK, t0 + q*B, g)
    add(dr, SN, t0 + 2*B + .006, .5 if s == 'A' else .62, .05)
    for i in range(4): add(dr, RIDE if s != 'A' else HAT, t0 + i*B + .004, .26 if i % 2 == 0 else .18, .35)
    if s != 'A':
        for i in range(4): add(dr, HAT, t0 + (i + .5)*B + .008, .12, .3)
    if bar % 4 == 3:
        for i, k in enumerate([0, 1, 1, 2, 3]): add(dr, TOM[k], t0 + (2.75 + i*.25)*B, .42, -.6 + k*.4)
    if sec(bar - 1) != s: add(dr, CR, t0, .3, -.2)
# --- guitar: a sustained string with pick, bends and slow vibrato, through a warm amp
def guitar(m, d, bend, drive):
    n = int((d + .12)*SR); t = np.arange(n)/SR; p = hz(m + bend*np.exp(-t/.075) + .16*np.sin(2*np.pi*4.6*t)*np.clip((t - .22)*3, 0, 1)); ph = 2*np.pi*np.cumsum(p)/SR; y = np.zeros(n)
    for k in range(1, 15): y += np.sin(ph*k + .3*k)*np.exp(-t*(.55 + .55*k))/k**1.15*abs(np.sin(np.pi*k*.21))*2
    y += hiss(n/SR, 1800, 5000, .006)*.12; return np.tanh(y*drive)/drive**.55*ease(n, .004, .1)
for bar in range(BARS):
    s, h = sec(bar), hook(bar)
    if s == 'end': add(gt, guitar(74, 3.6, -2, 1.6), bar*4*B, .55); add(gt, guitar(69, 3.6, 0, 1.2), bar*4*B, .3, -.3); continue
    if bar < 2: continue
    on = [i for i, m in enumerate(h) if m] + [16]; g = {'intro': .4, 'A': .62, 'B': .68, 'break': .55, 'C': .74}[s]
    for a, z in zip(on, on[1:]): add(gt, guitar(h[a], (z - a)*S, -2 if a == 0 and bar % 2 == 0 else -.6 if a % 3 == 0 else 0, 3.4 if s == 'C' else 1.1), bar*4*B + a*S, g, .12)
    if s == 'C': # a second guitar sings a third below
        for a, z in zip(on, on[1:]): add(gt, guitar({81: 77, 79: 76, 77: 74, 76: 72, 74: 70 if chord(bar)[1] in (34, 31) else 69, 72: 69, 69: 65, 67: 64}[h[a]], (z - a)*S, -.4, 2.6), bar*4*B + a*S, .3, -.5)
# --- organ through a turning speaker, and string-machine pads
for bar in range(BARS):
    s, (notes, root) = sec(bar), chord(bar); n = min(int(4*B*SR*1.06), N - int(bar*4*B*SR)); t = np.arange(n)/SR + bar*4*B; e = ease(n, .09, .16); y = np.zeros(n)
    for m in notes:
        for r, a in ((.5, .5), (1, 1), (1.5, .45), (2, .4), (3, .16), (4, .1)): y += np.sin(2*np.pi*hz(m)*r*t + r)*a
    lv = {'intro': .25, 'A': .5, 'B': .75, 'break': .7, 'C': 1, 'end': .8}[s]; rate = 6.3 if s in ('C', 'B') and bar % 4 > 1 else .85
    y = np.tanh(y*.22)*e*lv*.2; add(og, y*(1 + .32*np.sin(2*np.pi*rate*t)), bar*4*B, 1, -.45); add(og, y*(1 + .32*np.sin(2*np.pi*rate*t + 2)), bar*4*B, 1, .45)
for c in (0, 1):
    p = np.zeros(N)
    for bar in range(BARS):
        a = int(bar*4*B*SR); n = min(int(4*B*SR*1.3), N - a); g = {'intro': 1, 'A': .6, 'B': .7, 'break': 1.1, 'C': .85, 'end': 1}[sec(bar)]; t = np.arange(n)/SR
        for m in chord(bar)[0] + [chord(bar)[0][1] + 12]:
            for det in (-.07, .06): p[a:a+n] += (2*((hz(m + det*(1 - 2*c))*(t + .0009*np.sin(2*np.pi*.7*(t + bar*4*B) + c*2)/1) + rng.random()) % 1) - 1)*ease(n, .5, .55)*g
    lo, hi = flt(p, 700, 'lowpass'), flt(p, 2300, 'lowpass'); w = .5 - .5*np.cos(2*np.pi*tt/(16*B)); out = x = lo*(1 - .6*w) + hi*.6*w
    for k in range(4):
        y = np.empty(N); z = np.zeros(1)
        for i in range(0, N, 256): q = np.tan(np.pi*(300 + 900*(.5 + .5*np.sin(2*np.pi*.07*i/SR + c)))*(1 + .6*k)/SR); q = (q-1)/(q+1); y[i:i+256], z = lfilter([q, 1], [1, q], out[i:i+256], zi=z)
        out = y
    pd_[:, c] += (x + out)*.024
# --- round, patient bass
for bar in range(BARS):
    s, r = sec(bar), chord(bar)[1]
    pat = [(0, 16, 0)] if s in ('intro', 'break', 'end') else [(0, 5, 0), (6, 1.8, 12), (8, 5, 0), (14, 1.8, 7)] if bar % 2 == 0 else [(0, 5, 0), (7, 1, 7), (8, 4, 0), (12, 1.8, 10), (14, 1.8, 12)]
    for i, d, o in pat:
        if s == 'intro' and bar < 2: continue
        n = int(d*S*SR); t = np.arange(n)/SR; f = hz(r + o)*(1 - .02*np.exp(-t/.03)); ph = 2*np.pi*np.cumsum(f)/SR; add(bs, (np.sin(ph) + .42*np.sin(2*ph)*np.exp(-t/.5) + .18*np.sin(3*ph)*np.exp(-t/.25))*np.exp(-t/1.5)*ease(n, .008, .04), bar*4*B + i*S, .3 if len(pat) > 1 else .24)
# --- air: wind, and backwards guitar that pulls you into each section
wind = flt(rng.standard_normal((N, 2)), [250, 1400], 'bandpass')*(.5 + .5*np.sin(2*np.pi*tt*.09 + 4))[:, None]; amt = np.interp(tt/(4*B), [0, 3.5, 5, 19, 21, 23, 24, 31, 32], [1, .8, .1, .1, .8, .8, .1, .2, 1]); fx += wind*amt[:, None]*.035
for bar in (3, 11, 19, 23): n = int(4*B*SR); r = sum(guitar(m, 4*B - .12, 0, 1.4)[:n] for m in (74, 77, 81))[::-1]; add(fx, r*np.linspace(0, 1, len(r))**2.2, bar*4*B, .2, .3 - .6*(bar % 2))
# --- space
def echo(x, d, fb, k0=8):
    y = np.zeros_like(x); src = x.mean(1); n = int(d*SR)
    for k in range(1, k0): src = flt(src, 3800 - 280*k, 'lowpass', 1); y[n*k:, k % 2] += src[:N-n*k]*fb**k; y[n*k:, 1 - k % 2] += src[:N-n*k]*fb**k*.35
    return y
it = np.arange(int(4.2*SR))/SR; ir = flt(rng.standard_normal((len(it), 2))*np.exp(-it/.95)[:, None], [180, 4200], 'bandpass', 1); ir = np.vstack([np.zeros((int(.028*SR), 2)), ir]); ir /= np.sqrt((ir**2).sum(0))
rev = lambda x: np.stack([fftconvolve(x[:, c], ir[:, c])[:N] for c in range(2)], 1)
gt = flt(flt(gt, 5200, 'lowpass', 1), 180, 'highpass', 1); wet = echo(gt, 3*S, .52); send = gt*.6 + wet*.45 + og*.35 + pd_*.35 + fx*.8 + flt(dr, 260, 'highpass', 1)*.2
dr *= 1.35; bs *= .8; og *= 1.7; pd_ *= 3; gt *= .5; wet *= .75; send = gt*.6 + wet*.5 + og*.3 + pd_*.3 + fx*.8 + flt(dr, 260, 'highpass', 1)*.22
mix = dr*.62 + bs*.95 + og*.62 + pd_*.8 + gt*.72 + wet*.5 + fx*.8 + rev(send)*.42
mix = flt(mix, 28, 'highpass'); mix = np.tanh(mix/np.percentile(abs(mix), 99.9)*.72); e = int(2*SR); mix[-e:] *= (np.linspace(1, 0, e)**1.3)[:, None]; mix *= min(.89/abs(mix).max(), .105/np.sqrt((mix**2).mean()))
out = pathlib.Path(__file__).parent.parent/'songs'/'horizon.mp3'
subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '192k', str(out)], input=mix.astype(np.float32).tobytes(), check=True); print('wrote', out.name, round(N/SR, 2), 's')
for k, v in dict(drums=dr*.62, bass=bs*.95, organ=og*.62, pads=pd_*.8, guitar=gt*.72, echo=wet*.5, room=rev(send)*.42).items(): print(k, round(20*np.log10(np.sqrt((v[int(8*4*B*SR):int(12*4*B*SR)]**2).mean()) + 1e-9), 1), round(20*np.log10(np.sqrt((v[int(26*4*B*SR):int(30*4*B*SR)]**2).mean()) + 1e-9), 1))
