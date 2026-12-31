#!/usr/bin/env python3
"""The synth behind songs/horizon.mp3 (First Light): an original psychedelic track, made from maths. Needs numpy, scipy, ffmpeg.
The melody (hookA, hookB) must match the one in song.js, because the cubes follow it."""
import numpy as np, subprocess, pathlib
from scipy.signal import lfilter, fftconvolve, butter, sosfilt
SR = 44100; BPM = 124; B = 60 / BPM; S = B / 4; BARS = 32; N = int((BARS * 4 * B + 2.5) * SR); rng = np.random.default_rng(7)
A = [76,0,77,76,0,73,0,74,0,76,74,73,0,70,0,69]; H = [81,0,82,81,0,79,0,81,85,0,82,81,79,0,77,76]
hz = lambda m: 440 * 2 ** ((m - 69) / 12)
sec = lambda b: 'intro' if b < 4 else 'A' if b < 12 else 'B' if b < 20 else 'break' if b < 24 else 'C' if b < 31 else 'end'
hook = lambda b: H if sec(b) in 'BC' and b % 4 != 3 else A
bus = lambda: np.zeros((N, 2))
def add(b, x, t, g=1.0, pan=0.0):
    i = int(round(t * SR)); x = x[:max(0, N - i)]
    if i < 0: x = x[-i:]; i = 0
    b[i:i+len(x), 0] += x * g * np.cos((pan + 1) * np.pi / 4) * 1.414; b[i:i+len(x), 1] += x * g * np.sin((pan + 1) * np.pi / 4) * 1.414
def string(f, d, bright=1.0, bend=0.0, vib=0.0, buzz=1.0):
    """Plucked string with a curved bridge: overtones bloom one after another, which is the sitar and tanpura shimmer."""
    n = int(d * SR); t = np.arange(n) / SR; p = f * 2 ** ((bend * np.exp(-t / 0.045) + vib * np.sin(2*np.pi*5.4*t) * np.clip(t*4-.5, 0, 1)) / 12); ph = 2*np.pi*np.cumsum(p) / SR; y = np.zeros(n)
    for k in range(1, int(min(34, 11000 / f)) + 1):
        c = 0.05 * k * buzz * 0.55; bloom = np.exp(-((t - c * .35) ** 2) / (2 * (0.05 + 0.02 * k) ** 2)) * 1.5 + np.exp(-t * (1.1 + .16 * k)); y += np.sin(ph * k * (1 + .00006 * k * k) + k) * bloom * np.exp(-t * (.8 + .05 * k)) / k ** (1.25 - .35 * bright)
    return y * np.minimum(1, t / .0015) * np.minimum(1, (d - t) / .03) * .32
mem = {}
def st(*a, **k): key = (a, tuple(k.items())); mem.setdefault(key, None); mem[key] = string(*a, **k) if mem[key] is None else mem[key]; return mem[key]
def pluck(*a, **k): x = st(*a, **k); return x*np.exp(-np.arange(len(x))/SR*2.6) # shorter, so the melody stays clear
def sweep(x, fc, q):
    """Resonant low-pass whose cutoff moves: the acid sound. fc is an array of cutoffs."""
    y = np.empty_like(x); z = np.zeros(2); z2 = np.zeros(2); M = 64
    for i in range(0, len(x), M):
        w = 2*np.pi*min(fc[i], 15000)/SR; al = np.sin(w)/(2*q); c = np.cos(w); a0 = 1+al; b = np.array([(1-c)/2, 1-c, (1-c)/2])/a0; a = [1, -2*c/a0, (1-al)/a0]
        s, z = lfilter(b, a, x[i:i+M], zi=z); y[i:i+M], z2 = lfilter(b, a, np.tanh(s*1.2), zi=z2) if q < 3 else (s, z2)
    return y
def noise(d, lo, hi, dec): n = int(d*SR); return sosfilt(butter(2, [lo, min(hi, 20000)], 'bandpass', fs=SR, output='sos'), rng.standard_normal(n)) * np.exp(-np.arange(n)/SR/dec)
def kick(): t = np.arange(int(.32*SR))/SR; return np.sin(2*np.pi*(46*t + 118*.028*(1-np.exp(-t/.028)))) * np.exp(-t/.13) * np.minimum(1, t/.001) + .25*noise(.32, 1500, 6000, .004)
def tabla(f, d=.3, slide=0.): t = np.arange(int(d*SR))/SR; p = 2*np.pi*np.cumsum(f*(1 + slide*(1-np.exp(-t/.07))))/SR; return (np.sin(p) + .5*np.sin(p*2.01)*np.exp(-t/.05) + .3*np.sin(p*3.02)*np.exp(-t/.03)) * np.exp(-t/(d*.32)) * np.minimum(1, t/.001)
def clap():
    y = np.zeros(int(.2*SR))
    for k in (0, .011, .023): x = noise(.16, 900, 5200, .05); i = int(k*SR); y[i:i+len(x)] += x
    return y
K, CL, HT, OH = kick(), clap(), noise(.06, 7000, 15000, .012), noise(.22, 6000, 14000, .07)
DHA, NA, GE = tabla(98, .4, .35), tabla(415, .2), tabla(74, .45, .6)
dr, ld, dl, pd_, bs, fx = bus(), bus(), bus(), bus(), bus(), bus()
tt = np.arange(N)/SR
for bar in range(BARS):
    t0, s = bar*4*B, sec(bar)
    # tanpura: Sa Sa Pa, forever
    for i, m in enumerate([52, 57, 57, 45]):
        for k in range(1): add(dl, st(hz(m), 3.4, .8, buzz=1.6), t0 + i*B, .34 if s != 'C' else .22, [-.6, .5, -.3, .2][i])
    if s == 'end':
        add(dr, K, t0); add(dr, CL, t0, .4)
        for m, p in ((45, 0), (57, -.5), (64, .5), (69, -.2), (73, .3), (76, 0)): add(ld, string(hz(m), 3.2, .9, buzz=1.8), t0, .8, p)
        continue
    if s not in ('break',):
        for i in range(4): add(dr, K, t0 + i*B, .95)
    else: add(dr, K, t0, .8); add(dr, GE, t0 + 2.5*B, .5)
    if s in 'ABC':
        for i in (1, 3): add(dr, CL, t0 + i*B, .34, .1)
        for i in range(16): add(dr, OH if i % 4 == 2 else HT, t0 + i*S, .34 if i % 4 == 2 else .2 + .06*(i % 2), .55*np.sin(bar*4 + i*.8))
    if s != 'intro' or bar > 1:
        for i, d, g in [(0, DHA, .6), (3, NA, .32), (6, NA, .4), (7, NA, .25), (8, GE, .55), (10, DHA, .4), (11, NA, .28), (13, NA, .34), (14, NA, .4)]: add(dr, d, t0 + i*S, g*(1.1 if s == 'break' else .85), .4 if d is NA else -.25)
        if bar % 4 == 3:
            for i in range(8): add(dr, NA if i % 3 else DHA, t0 + (12 + i*.5)*S, .22 + .03*i, .5 - i*.12)
    # lead: sitar on the melody; the notes the cubes follow
    if s != 'intro' or bar > 1:
        for i, m in enumerate(hook(bar)):
            if m: add(ld, pluck(hz(m), 1.1, 1.0, bend=-1.0 if i % 8 == 0 else -.35, vib=.18 if i % 4 == 0 else 0, buzz=1.2), t0 + i*S, .9 if s != 'intro' else .55, .25*np.sin(i))
            if m and s == 'C': add(ld, pluck(hz(m-12), .7, 1.0, bend=.5, buzz=.7), t0 + i*S, .5, -.35)
    # a flute-like tape organ answers in B and C
    if s in 'BC' and bar % 2 == 1:
        for i, m, d in [(4, 81, 3), (7, 82, 1), (8, 79, 4), (12, 77, 4)]:
            t = np.arange(int(d*S*1.15*SR))/SR; p = 2*np.pi*hz(m)*t + .5*np.sin(2*np.pi*5.7*t)*np.clip(t*5, 0, 1); add(pd_, (np.sin(p) + .22*np.sin(2*p) + .08*np.sin(3*p)) * np.minimum(1, t/.04)*np.minimum(1, (t[-1]-t)/.05), t0 + i*S, .16, .5*(-1)**i)
    # backwards strings pull you into each new section
    if sec(bar + 1) != s:
        r = string(hz(69), 4*B, 1, buzz=2)[::-1]*np.linspace(0, 1, int(4*B*SR))**2; add(fx, r, t0, .9, -.4); add(fx, string(hz(73), 4*B, 1, buzz=2)[::-1]*np.linspace(0, 1, int(4*B*SR))**2, t0, .7, .4); add(fx, (noise(4*B, 500, 9000, 99)*np.linspace(0, 1, int(4*B*SR))**3), t0, .12)
        add(fx, noise(2.2, 3000, 14000, .7), (bar+1)*4*B, .22)
# acid bass, one long line so the filter can breathe
root = lambda b: [33, 33, 34, 31][b % 4]; f = np.zeros(N); gate = np.zeros(N); acc = np.zeros(N)
for bar in range(BARS):
    s = sec(bar)
    if s in ('intro', 'end'): continue
    for i in range(16):
        if s == 'break' and i % 8: continue
        on = [1,0,1,1,0,1,1,0,1,0,1,1,0,1,0,1][i] or s == 'break'; a = int((bar*4*B + i*S)*SR); L = int(S*SR*(6 if s == 'break' else .92)); m = root(bar) + [0,0,12,0,0,0,12,0,0,0,1,12,0,7,0,12][i]*(s != 'break'); f[a:a+int(S*SR*(8 if s == 'break' else 1))+2] = hz(m)
        if on: e = np.exp(-np.arange(L)/SR/(.9 if s == 'break' else .12)); e *= np.minimum(1, np.arange(L)[::-1]/300)*np.minimum(1, np.arange(L)/60); gate[a:a+L] = np.maximum(gate[a:a+L], e[:N-a]); acc[a:a+L] = e[:N-a]*(1.6 if i % 4 == 3 else 1)
f = np.where(f == 0, hz(33), f); f = lfilter([.0025], [1, -.9975], f - f[0]) + f[0]; saw = 2*((np.cumsum(f)/SR) % 1) - 1; lfo = .5 + .5*np.sin(2*np.pi*tt/(16*B) - 1.3)
b = sweep(saw*gate, 120 + (500 + 1900*lfo)*acc, 6.5); sub = np.sin(2*np.pi*np.cumsum(f)/SR)*gate; bs += (np.tanh(b*1.5)*.34 + sub*.42)[:, None]
# phasing pad: A, A, B-flat over A, G minor over A
ch = [[57, 61, 64, 69], [57, 61, 67, 69], [58, 62, 65, 69], [55, 58, 62, 69]]
for side in (0, 1):
    p = np.zeros(N)
    for bar in range(BARS):
        a = int(bar*4*B*SR); n = min(int(4*B*SR*1.12), N-a); t = np.arange(n)/SR; e = np.minimum(1, t/.35)*np.clip((t[-1]-t)/.4, 0, 1); g = {'intro': .7, 'A': .55, 'B': .65, 'break': .9, 'C': .8, 'end': 1}[sec(bar)]
        for m in ch[bar % 4 if sec(bar) != 'end' else 0]:
            for det in (-.09, .07): w = hz(m + det*(1 if side else -1) + .0)*(1 + .0022*np.sin(2*np.pi*.63*(t + bar*4*B) + side)); p[a:a+n] += (2*((np.cumsum(w)/SR + rng.random()) % 1) - 1)*e*g
    p = sosfilt(butter(2, [160, 2600], 'bandpass', fs=SR, output='sos'), p); out = p.copy()
    for k in range(4): # moving notches
        M = 256; y = np.empty(N); z = np.zeros(1); x = out
        for i in range(0, N, M): c = np.tan(np.pi*(350 + 1500*(.5 + .5*np.sin(2*np.pi*.11*i/SR + side*1.4)))*(1 + .7*k)/SR); c = (c-1)/(c+1); y[i:i+M], z = lfilter([c, 1], [1, c], x[i:i+M], zi=z)
        out = y
    pd_[:, side] += (p + out)*.02
# echoes that bounce, and a very large room
def echo(x, d, fb, taps=7):
    y = np.zeros_like(x); n = int(d*SR); src = sosfilt(butter(1, [300, 4200], 'bandpass', fs=SR, output='sos'), x.mean(1))
    for k in range(1, taps): y[n*k:, k % 2] += src[:N-n*k]*fb**k; y[n*k:, 1 - k % 2] += src[:N-n*k]*fb**k*.25
    return y
ir_t = np.arange(int(3.4*SR))/SR; ir = np.stack([sosfilt(butter(1, [220, 5200], 'bandpass', fs=SR, output='sos'), rng.standard_normal(len(ir_t))*np.exp(-ir_t/.75)) for _ in range(2)], 1); ir /= np.sqrt((ir**2).sum(0))
rev = lambda x: np.stack([fftconvolve(x[:, c], ir[:, c])[:N] for c in range(2)], 1)
ld *= .8; ld2 = ld*.62 + echo(ld, 3*S, .5)*.24; send = ld*.3 + dl*.25 + pd_*.6 + fx*.7 + dr*.06
duck = np.ones(N)
for bar in range(BARS):
    if sec(bar) in ('A', 'B', 'C', 'intro'):
        for i in range(4): a = int((bar*4 + i)*B*SR); L = int(.24*SR); duck[a:a+L] = np.minimum(duck[a:a+L], .45 + .55*np.linspace(0, 1, L)**.7)
bed = (dl*.3 + pd_ + fx*.45 + rev(send)*.3)*duck[:, None]
# the bed drifts around your head, and swims through a flanger in the break
pan = .22*np.sin(2*np.pi*tt/(8*B)); bed = np.stack([bed[:, 0]*(1-pan) + bed[:, 1]*.12, bed[:, 1]*(1+pan) + bed[:, 0]*.12], 1)
w = np.zeros(N); a, z = int(20*4*B*SR), int(24*4*B*SR); w[a:z] = np.minimum(1, np.minimum(np.arange(z-a), np.arange(z-a)[::-1])/(SR*.4)); dly = (.0012 + .0035*(.5 + .5*np.sin(2*np.pi*tt*.17)))*SR
mix = bed + ld2*.95 + bs*np.maximum(duck, .6)[:, None]
for c in (0, 1): mix[:, c] += w*.75*np.interp(np.arange(N) - dly, np.arange(N), mix[:, c])
mix += dr*.95; mix = sosfilt(butter(2, 28, 'highpass', fs=SR, output='sos'), mix, axis=0)
lev = np.sqrt(np.convolve((mix**2).mean(1), np.ones(SR//5)/(SR//5), 'same')) + 1e-6; mix *= (np.minimum(1.25, (np.percentile(lev, 85)/lev)**.12))[:, None]
mix = np.tanh(mix/np.percentile(abs(mix), 99.9)*.8); end = int(1.6*SR); mix[-end:] *= np.linspace(1, 0, end)[:, None]**1.4; mix *= min(.89/abs(mix).max(), .1/np.sqrt((mix**2).mean()))
out = pathlib.Path(__file__).parent.parent/'songs'/'horizon.mp3'
subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '192k', str(out)], input=mix.astype(np.float32).tobytes(), check=True); print('wrote', out, round(N/SR, 2), 's')
