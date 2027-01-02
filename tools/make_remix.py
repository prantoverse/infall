"""Stitches the remix: a stretch of each guest song, cut on the bar, with the cubes each song already has. Needs numpy and ffmpeg. Run from the repo root."""
import json, subprocess, numpy as np
SR = 44100; BEAT = 0.5
# song, tempo, a downbeat in seconds, first bar, last bar
PARTS = [('ladyblue', 100, .5993, 28, 40), ('decision', 86, .6670, 40, 50), ('takeme', 140, .0035, 48, 64), ('aeon', 140, .0057, 40, 56), ('bundle', 176, .1069, 96, 116)]
IN, OUT = 1.15, 0.6  # no cubes this long after a fall, and before one
rng = np.random.default_rng(5); mix, at, falls, L = [], 0.0, [], {k: [] for k in ('easy', 'normal', 'hard', 'insane')}
load = lambda n: np.frombuffer(subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', f'songs/{n}.mp3', '-ar', str(SR), '-ac', '2', '-f', 'f32le', '-'], capture_output=True, check=True).stdout, np.float32).reshape(-1, 2).astype(float)
for i, (n, bpm, off, a, b) in enumerate(PARTS):
    bar = 240 / bpm; t0 = off + a * bar; t1 = off + b * bar; x = load(n)[round(t0 * SR):round(t1 * SR)].copy(); x *= .13 / np.sqrt((x ** 2).mean()); f = int(.02 * SR); x[:f] *= np.linspace(0, 1, f)[:, None]; x[-f:] *= np.linspace(1, 0, f)[:, None]
    if i == len(PARTS) - 1: z = int(3 * SR); x[-z:] *= (np.linspace(1, 0, z) ** 1.4)[:, None]
    j = json.load(open(f'songs/{n}.json')); beat = 60 / j['bpm']
    for k in L:
        for q, c, r, d in j['levels'][k]:
            t = j['offset'] + q * beat - t0
            if (IN if i else 2.4) <= t <= t1 - t0 - (OUT if i < len(PARTS) - 1 else 1.5): L[k].append([round((at + t) / BEAT, 4), c, r, d])
    if i: falls.append([round(at, 3), n])
    mix.append(x); at += len(x) / SR
y = np.vstack(mix)
for t, _ in falls:  # a rush of air that swells into each fall, and a low drop as you land
    n = int(1.1 * SR); w = rng.standard_normal(n); s = np.fft.rfft(w); fr = np.fft.rfftfreq(n, 1 / SR); s *= np.exp(-((np.log(fr + 1) - np.log(900)) / .9) ** 2); w = np.fft.irfft(s, n); w /= abs(w).max(); e = np.linspace(0, 1, n) ** 3; i0 = round(t * SR) - n; y[i0:i0 + n] += (w * e * .22)[:, None]
    m = int(.9 * SR); u = np.arange(m) / SR; y[round(t * SR):round(t * SR) + m] += (np.sin(2 * np.pi * (70 * u - 22 * u * u)) * np.exp(-u * 4.5) * .30 * np.minimum(1, u / .012))[:, None]
y.astype(np.float32).tofile('/tmp/remix.raw')
subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '/tmp/remix.raw', '-af', 'loudnorm=I=-17:TP=-1.5:LRA=14', '-ar', str(SR), '-c:a', 'libmp3lame', '-b:a', '128k', 'songs/remix.mp3'], check=True)
json.dump({'bpm': 60 / BEAT, 'offset': 0, 'end': int(at / BEAT), 'levels': L}, open('songs/remix.json', 'w'), separators=(',', ':'))
print('length', round(at, 1), 'falls', falls, {k: len(v) for k, v in L.items()})
