#!/usr/bin/env python3
"""Run before each push. Stamps one version on the page and every script, so a browser never mixes an old page with new code."""
import re, time, json, pathlib
v = time.strftime('%m%d%H%M%S'); root = pathlib.Path(__file__).parent
mods = ['world.js','tales.js','song.js','maps.js','automap.js','listen.js','camera.js']
p = root/'index.html'; h = p.read_text()
imports = {'three': './lib/three.module.min.js', **{'./'+m: f'./{m}?v={v}' for m in mods}}
h = re.sub(r'<script type="importmap">.*?</script>', '<script type="importmap">'+json.dumps({'imports': imports}, separators=(',', ':'))+'</script>', h)
h = re.sub(r'<html lang="en"[^>]*>', f'<html lang="en" data-v="{v}">', h)
for m in ['game.js'] + mods: h = re.sub(r'((?:href|src)=")'+re.escape(m)+r'(?:\?v=\d+)?"', rf'\g<1>{m}?v={v}"', h)
p.write_text(h)
g = root/'game.js'; s = g.read_text(); s = re.sub(r"const VERSION = '\d*';", f"const VERSION = '{v}';", s); g.write_text(s); print('version', v)
