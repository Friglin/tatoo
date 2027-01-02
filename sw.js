// Fa funzionare l'app senza internet. Conserva solo i file dell'app: foto, progetti e richieste a Google non passano da qui.
// APP e BIG li scrive tools/build_site.sh: BIG sono i file pesanti, scaricati di nuovo solo se cambiano davvero.
const V = 'f7fa01ac21d4', APP = ["css/editor.css", "css/style.css", "css/tela.css", "fonts/inter.woff2", "icon-192.png", "icon-512.png", "icon-apple.png", "icon-mask.png", "", "js/ICONE.txt", "js/app.js", "js/area.js", "js/bezier.js", "js/blend.js", "js/body-ai.js", "js/body-worker.js", "js/body.js", "js/brush.js", "js/brushes.js", "js/calc-ops.js", "js/calc-worker.js", "js/calc.js", "js/chat.js", "js/client.js", "js/color.js", "js/cover.js", "js/dab.js", "js/designs.js", "js/device.js", "js/dock.js", "js/document.js", "js/drawer.js", "js/edges.js", "js/editor.js", "js/export.js", "js/face-net.js", "js/face.js", "js/figure.js", "js/filters.js", "js/frame.js", "js/fx.js", "js/gemini.js", "js/geometry.js", "js/gestures.js", "js/icons.js", "js/info.js", "js/ink.js", "js/install.js", "js/keys.js", "js/lapse.js", "js/layers.js", "js/library.js", "js/line.js", "js/liquid.js", "js/menu.js", "js/moles-net.js", "js/moles.js", "js/motion.js", "js/nei.js", "js/nn.js", "js/panels.js", "js/parts.js", "js/penne.js", "js/pixels.js", "js/plan.js", "js/plans.js", "js/pose.js", "js/print.js", "js/printer.js", "js/projects.js", "js/psd.js", "js/psdoc.js", "js/puppet.js", "js/quick.js", "js/reference.js", "js/render.js", "js/report.js", "js/rim.js", "js/rows.js", "js/scan.js", "js/segnala.js", "js/select.js", "js/settings.js", "js/sheet.js", "js/sky.js", "js/snap.js", "js/spaces.js", "js/stencil.js", "js/steps.js", "js/store.js", "js/studio.js", "js/symmetry.js", "js/tags.js", "js/tela.js", "js/titles.js", "js/traits.js", "js/view3d.js", "js/warp.js", "manifest.webmanifest", "samples/braccio.jpg", "samples/home.jpg"], BIG = {"vendor/body-model.wasm": "9eba6d4a1ad4", "vendor/face-model.wasm": "b99e033707bc", "vendor/ort-wasm-simd-threaded.mjs": "c0bc2244e2c9", "vendor/ort-wasm-simd-threaded.wasm": "3260fcdb33b4", "vendor/ort.wasm.min.mjs": "d27154a28588", "vendor/pose-model.wasm": "e92b8d9ee952"}, HERE = new URL('./', self.location).href, NAME = 'pt-app-' + V, HEAVY = 'pt-rete', going = new Map();
const mine = p => HERE + p + '?' + BIG[p];
self.addEventListener('install', e => e.waitUntil(caches.open(NAME).then(c => c.addAll(APP.map(p => new Request(HERE + p, { cache: 'no-cache' }))))));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const n of await caches.keys()) if (n.startsWith('pt-app-') && n !== NAME) await caches.delete(n);
  const c = await caches.open(HEAVY), keep = new Set(Object.keys(BIG).map(mine)); for (const r of await c.keys()) if (!keep.has(r.url)) await c.delete(r); await self.clients.claim();
})()));
const have = async p => (await caches.open(HEAVY)).match(mine(p));
const hash = async b => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map(v => v.toString(16).padStart(2, '0')).join('').slice(0, 12);
/**
 * Mette da parte un file pesante, a pagina gia' servita: sdoppiare lo scaricamento mentre arriva a volte lo blocca. Si legge per intero (a pezzi Chrome puo' dare "network error"),
 * prima dalla memoria del browser, e si conserva solo se e' proprio la versione giusta.
 */
const keep = async p => { for (const cache of ['force-cache', 'reload']) { const r = await fetch(HERE + p, { cache }); if (!r.ok) return false; const b = await r.arrayBuffer(); if (await hash(b) !== BIG[p]) continue; await (await caches.open(HEAVY)).put(mine(p), new Response(b, { headers: r.headers })); return true; } return false; };
const fill = async p => { try { if (going.has(p)) return await going.get(p); if (await have(p)) return true; const job = keep(p).finally(() => going.delete(p)); going.set(p, job); return await job; } catch (x) { console.warn('Copia non salvata', x); return false; } };
/** Pagina isolata: il browser concede piu' processori alla rete (SharedArrayBuffer). GitHub Pages non puo' mandare queste intestazioni, le aggiunge questo file dalla seconda apertura. */
const alone = r => { if (!r || r.type === 'opaqueredirect' || r.type === 'error' || r.status === 304) return r; const h = new Headers(r.headers); h.set('Cross-Origin-Opener-Policy', 'same-origin'); h.set('Cross-Origin-Embedder-Policy', 'require-corp'); h.set('Cross-Origin-Resource-Policy', 'same-origin'); return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h }); };
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || !u.href.startsWith(HERE)) return; const p = e.request.mode === 'navigate' ? '' : (u.origin + u.pathname).slice(HERE.length);
  if (Object.hasOwn(BIG, p)) return e.respondWith(have(p).then(r => r || fetch(e.request)).then(alone));
  if (APP.includes(p)) e.respondWith(caches.open(NAME).then(c => c.match(HERE + p)).then(r => r || fetch(e.request)).then(alone));
});
self.addEventListener('message', e => {
  if (e.data === 'aggiorna') self.skipWaiting();
  if (e.data === 'aggiorna-da-solo') e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(l => l.length < 2 && self.skipWaiting())); // con un'altra scheda aperta decide chi la usa
  if (e.data === 'tutto') e.waitUntil((async () => { let ok = true; for (const p of Object.keys(BIG)) ok = await fill(p) && ok; e.source?.postMessage({ offline: ok }); })());
});
