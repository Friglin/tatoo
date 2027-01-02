#!/bin/sh
# Prepara dist/prova-tatuaggio, il sito pronto (lo carica tools/pubblica.sh): solo i file che la pagina usa, piu' tools/site (icone, uso senza internet, regole di sicurezza).
set -e
cd "$(dirname "$0")/.."; O=dist/prova-tatuaggio; rm -rf dist; mkdir -p $O/samples $O/vendor
cp -r index.html css js fonts $O/; cp samples/home.jpg samples/braccio.jpg $O/samples/; cp tools/site/* $O/
for f in body-model.wasm pose-model.wasm face-model.wasm ort.wasm.min.mjs ort-wasm-simd-threaded.mjs ort-wasm-simd-threaded.wasm; do cp vendor/$f $O/vendor/; done
python3 - $O <<'P'
import hashlib, json, pathlib, re, subprocess, sys
o = pathlib.Path(sys.argv[1]); h = lambda b: hashlib.sha256(b).hexdigest()[:12]
ver = subprocess.run(['git', 'log', '-1', '--format=%h del %cs'], capture_output=True, text=True).stdout.strip() or 'di prova'; page = o / 'index.html'; s = page.read_text(); assert s.count('</head>') == 1
# GitHub Pages non applica _headers: le stesse regole di sicurezza vanno anche nella pagina, prima di tutto il resto
csp = next(l.split(':', 1)[1].strip() for l in (o / '_headers').read_text().splitlines() if 'Content-Security-Policy:' in l); csp = '; '.join(r for r in csp.split('; ') if not r.startswith('frame-ancestors'))
m = re.search(r'<meta charset[^>]*>', s); s = s[:m.end()] + f'<meta http-equiv="Content-Security-Policy" content="{csp}"><meta name="calco-versione" content="{ver}"><meta name="robots" content="noindex"><meta name="referrer" content="strict-origin-when-cross-origin">' + s[m.end():]
page.write_text(s.replace('</head>', '<link rel="manifest" href="manifest.webmanifest"><link rel="icon" href="icon-192.png"><link rel="apple-touch-icon" href="icon-apple.png"></head>'))
files = sorted(p.relative_to(o).as_posix() for p in o.rglob('*') if p.is_file() and p.name not in ('_headers', 'sw.js', 'OFL.txt'))
big = {f: h((o / f).read_bytes()) for f in files if f.startswith('vendor/')}; app = ['' if f == 'index.html' else f for f in files if f not in big]
sw = o / 'sw.js'; t = sw.read_text(); v = h(t.encode() + b''.join((o / f).read_bytes() for f in files if f not in big) + json.dumps(big).encode())
sw.write_text(t.replace('__V__', v).replace('__APP__', json.dumps(app)).replace('__BIG__', json.dumps(big))); print('versione', v)
P
du -sh $O
