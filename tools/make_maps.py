"""Maps every guest song ahead of time and writes songs/<id>.json. Needs playwright. Run from the repo root: python3 tools/make_maps.py id id ..."""
import sys, json, threading, functools, http.server
from playwright.sync_api import sync_playwright
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Q); threading.Thread(target=srv.serve_forever, daemon=True).start()
JS = """async (id) => { const { analyse, mapFrom } = await import('/automap.js'), { LEVELS, starsOf } = await import('/maps.js');
  const buf = await new OfflineAudioContext(2, 1, 44100).decodeAudioData(await (await fetch(`/songs/${id}.mp3`)).arrayBuffer()), a = await analyse(buf), beat = 60 / a.bpm, levels = {}, stars = {};
  for (const k in LEVELS) { const m = mapFrom(a, LEVELS[k]); stars[k] = [m.length, +starsOf(m, beat, LEVELS[k]).toFixed(1)]; levels[k] = m.map((n) => [+n.b.toFixed(4), n.c, n.r, n.d]); }
  return [{ bpm: a.bpm, offset: +a.offset.toFixed(4), end: Math.floor((buf.duration - a.offset) / beat), levels }, stars]; }"""
with sync_playwright() as p:
    b = p.chromium.launch(); g = b.new_page(); g.goto(f'http://127.0.0.1:{srv.server_port}/README.md')
    for i in sys.argv[1:]:
        out, stars = g.evaluate(JS, i); json.dump(out, open(f'songs/{i}.json', 'w'), separators=(',', ':')); print(i, out['bpm'], out['offset'], stars)
    b.close()
