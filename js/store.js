// Archivio dei progetti: IndexedDB, solo in questo browser. Due tabelle: schede leggere per l'elenco, contenuti pesanti a parte.
// blobs: "<id>/photo" foto originale, "<id>/scan" pelle, zone e profondita', "<id>/art/<n>" stencil caricati.
import { tidyFx } from './fx.js';
import { tidyFlt } from './filters.js';
import { tidyBif } from './blend.js';
import { tidyPup } from './puppet.js';
import { tidyAxis } from './symmetry.js';
let db = null, mem = null; const wait = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
/** Ritorna true se i dati restano salvati, false se il browser li tiene solo finche' la pagina e' aperta. */
export async function openStore(name = 'prova-tatuaggio') {
  try {
    const r = indexedDB.open(name, 1); r.onupgradeneeded = () => { r.result.createObjectStore('projects', { keyPath: 'id' }); r.result.createObjectStore('blobs'); };
    db = await Promise.race([wait(r), new Promise((_, no) => setTimeout(no, 6000, new Error('archivio non risponde')))]); return true;
  } catch (x) { console.warn('Archivio non disponibile', x); mem = { projects: new Map(), blobs: new Map() }; return false; }
}
const table = (n, m) => db.transaction(n, m).objectStore(n);
export const all = async () => mem ? [...mem.projects.values()] : wait(table('projects').getAll());
export const get = async id => mem ? structuredClone(mem.projects.get(id)) : wait(table('projects').get(id));
export const blob = async key => mem ? mem.blobs.get(key) : wait(table('blobs').get(key));
const range = id => IDBKeyRange.bound(id + '/', id + '/\uffff');
export const keys = async id => mem ? [...mem.blobs.keys()].filter(k => k.startsWith(id + '/')) : wait(table('blobs').getAllKeys(range(id)));
/** Scrive scheda e contenuti insieme: o tutto o niente. Un contenuto null viene cancellato. */
export function write(p, blobs = {}) {
  if (mem) { mem.projects.set(p.id, structuredClone(p)); for (const [k, v] of Object.entries(blobs)) v === null ? mem.blobs.delete(k) : mem.blobs.set(k, v); return Promise.resolve(); }
  return new Promise((ok, no) => { const t = db.transaction(['projects', 'blobs'], 'readwrite'); t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error || new Error('scrittura annullata')); t.objectStore('projects').put(p); const b = t.objectStore('blobs'); for (const [k, v] of Object.entries(blobs)) v === null ? b.delete(k) : b.put(v, k); });
}
/** Contenuti fuori dai progetti: "stencil/<id>" stencil salvati, "studio/draft" foglio a mano, "chat/<id>" chat intere, "chats/<id>" voci della cronologia. null cancella. */
export function put(key, v) {
  if (mem) { v === null ? mem.blobs.delete(key) : mem.blobs.set(key, v); return Promise.resolve(); }
  return new Promise((ok, no) => { const t = db.transaction('blobs', 'readwrite'); t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error || new Error('scrittura annullata')); const b = t.objectStore('blobs'); v === null ? b.delete(key) : b.put(v, key); });
}
/** Piu' contenuti in una volta sola: o tutti o nessuno. */
export function puts(all) {
  if (mem) { for (const [k, v] of Object.entries(all)) v === null ? mem.blobs.delete(k) : mem.blobs.set(k, v); return Promise.resolve(); }
  return new Promise((ok, no) => { const t = db.transaction('blobs', 'readwrite'); t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error || new Error('scrittura annullata')); const b = t.objectStore('blobs'); for (const [k, v] of Object.entries(all)) v === null ? b.delete(k) : b.put(v, k); });
}
export const list = async prefix => mem ? [...mem.blobs].filter(([k]) => k.startsWith(prefix)).map(([, v]) => v) : wait(table('blobs').getAll(IDBKeyRange.bound(prefix, prefix + '\uffff')));
export function remove(id) {
  if (mem) { mem.projects.delete(id); for (const k of [...mem.blobs.keys()]) if (k.startsWith(id + '/')) mem.blobs.delete(k); return Promise.resolve(); }
  return new Promise((ok, no) => { const t = db.transaction(['projects', 'blobs'], 'readwrite'); t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error); t.objectStore('projects').delete(id); t.objectStore('blobs').delete(range(id)); });
}

/* ---------- file di progetto e backup: JSON, con immagini e mappe in base64 ---------- */
const ARR = { Uint8Array, Int8Array, Float32Array };
function b64(bytes) { let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768)); return btoa(s); }
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
export async function pack(v) {
  if (v instanceof Blob) return { $: 'Blob', type: v.type, d: b64(new Uint8Array(await v.arrayBuffer())) };
  if (ArrayBuffer.isView(v)) return { $: v.constructor.name, d: b64(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)) };
  if (Array.isArray(v)) return Promise.all(v.map(pack)); if (v && typeof v === 'object') { const o = {}; for (const k of Object.keys(v)) o[k] = await pack(v[k]); return o; } return v;
}
export function unpack(v) {
  if (Array.isArray(v)) return v.map(unpack); if (!v || typeof v !== 'object') return v;
  if (v.$ === 'Blob') { if (!/^image\//.test(v.type)) throw new Error('contenuto non ammesso'); return new Blob([unb64(v.d)], { type: v.type }); }
  if (ARR[v.$]) return new ARR[v.$](unb64(v.d).buffer); return Object.fromEntries(Object.entries(v).filter(([k]) => k !== '__proto__').map(([k, q]) => [k, unpack(q)]));
}
/** File con uno o piu' progetti; lib: anche stencil salvati e chat. */
export async function exportFile(ids, lib = false) {
  const out = ['{"app":"prova-tatuaggio","v":1,"projects":['];
  for (const [i, id] of ids.entries()) { const p = await get(id), b = {}; if (!p) continue; for (const k of await keys(id)) b[k.slice(id.length + 1)] = await blob(k); out.push((i ? ',' : '') + JSON.stringify(await pack({ p, b }))); }
  const st = [], dirs = lib && await blob('lib/folders') || []; if (lib) for (const s of await list('stencil/')) st.push(JSON.stringify(await pack(s))); const ch = []; if (lib) for (const c of await list('chat/')) ch.push(JSON.stringify(await pack(c)));
  return new Blob([...out, ']', dirs.length ? `,"folders":${JSON.stringify(dirs)}` : '', st.length ? `,"stencils":[${st.join()}]` : '', ch.length ? `,"chats":[${ch.join()}]` : '', '}'], { type: 'application/json' });
}
export const newId = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const str = (v, n = 4000) => typeof v === 'string' ? v.slice(0, n) : '', num = (v, d = 0) => Number.isFinite(v) ? v : d;
/** Porta una scheda letta da file alla forma attesa: il file puo' venire da chiunque. */
export function tidyProject(q, parts) {
  const c = q.client || {}, arts = (Array.isArray(q.arts) ? q.arts : []).filter(a => a && Number.isInteger(a.id) && a.id > 0).map(a => ({ id: a.id, cut: Math.min(.5, Math.max(0, num(a.cut, .08))), name: str(a.name, 200), ...(Number.isInteger(a.sample) && a.sample >= 0 && a.sample < 4 ? { sample: a.sample } : {}) })), has = new Set(arts.map(a => a.id));
  const work = w => { if (!w || typeof w !== 'object') return null; const P = w.params || {}; return { age: [0, 1, 2, 3, 4].includes(w.age) ? w.age : 1, sel: Number.isInteger(w.sel) ? w.sel : -1, layers: (Array.isArray(w.layers) ? w.layers : []).filter(l => l && has.has(l.art) && [l.x, l.y, l.w, l.h, l.rot].every(Number.isFinite)).map(l => ({ art: l.art, x: l.x, y: l.y, w: Math.min(80, Math.max(.5, l.w)), h: Math.min(80, Math.max(.5, l.h)), rot: l.rot, flip: !!l.flip, opacity: Math.min(1, Math.max(.2, num(l.opacity, .94))), ...Object.fromEntries(['lit', 'dim'].filter(k => num(l[k], 0) > 0).map(k => [k, Math.min(1, l[k])])), ...(l.area ? { area: str(l.area, 40) } : {}), ...(l.skip ? { skip: true } : {}) })), ...(w.params ? { params: { part: parts.includes(P.part) ? P.part : 'avambraccio', depth: num(P.depth, 1), rel: num(P.rel, 1), ai: num(P.ai, .2), cm: P.cm > 0 ? P.cm : null } } : {}) }; };
  const zones = Array.isArray(q.zones) ? q.zones.filter(z => parts.includes(z)) : null;
  return { ...(q.trial === true ? { trial: true } : {}), id: str(q.id, 60), title: str(q.title, 200), desc: str(q.desc), notes: str(q.notes), state: str(q.state, 40), date: /^\d{4}-\d\d-\d\d$/.test(q.date) ? q.date : '', zones: zones && zones.length ? zones : null, found: str(q.found, 200), client: { first: str(c.first, 100), last: str(c.last, 100), phone: str(c.phone, 60), mail: str(c.mail, 200) },
    created: num(q.created, Date.now()), updated: num(q.updated, Date.now()), arts, work: work(q.work), versions: (Array.isArray(q.versions) ? q.versions : []).map(v => ({ id: str(v.id, 60) || newId(), name: str(v.name, 200), at: num(v.at, Date.now()), work: work(v.work), thumb: v.thumb instanceof Blob ? v.thumb : null })).filter(v => v.work), thumb: q.thumb instanceof Blob ? q.thumb : null };
}
const MODE = /^[a-z-]{3,20}$/, nums = (v, n) => Array.isArray(v) && v.length === n && v.every(Number.isFinite), COL = v => /^#[0-9a-f]{6}$/i.test(v) ? v : null;
/** Deformazione di un livello letta da file: quattro angoli oppure una griglia completa. */
export function tidyWarp(w) {
  const b = w?.b, ok = v => Number.isFinite(v) && Math.abs(v) < 1e5, P = (l, n) => Array.isArray(l) && l.length === n && l.every(p => Array.isArray(p) && p.length === 2 && p.every(ok)); if (!b || !['x0', 'y0', 'x1', 'y1'].every(k => ok(b[k])) || !(b.x1 > b.x0 && b.y1 > b.y0)) return null; const B = { x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1 };
  if (w.pup) { const p = tidyPup(w.pup); return p && { b: B, pup: p }; } if (P(w.q, 4)) return { b: B, q: w.q.map(p => [...p]) }; const K = a => Array.isArray(a) && a.length > 1 && a.length < 33 && a.every((v, i) => ok(v) && (!i || v > a[i - 1])), n = w.net; return n && K(n.u) && K(n.v) && P(n.p, (3 * n.u.length - 2) * (3 * n.v.length - 2)) ? { b: B, net: { u: [...n.u], v: [...n.v], p: n.p.map(p => [...p]) } } : null;
}
/** Documento a livelli dell'editor letto da file; null se non e' usabile. */
export function tidyDoc(d) {
  const f = (v, q, a, b) => Math.min(b, Math.max(a, num(v, q))), im = b => b instanceof Blob; if (!d || d.v !== 2 || !(d.w >= 1 && d.h >= 1 && d.w * d.h <= 4e7)) return null; const plain = (v, n = 0) => typeof v === 'number' ? num(v) : typeof v === 'string' ? str(v, 20) : Array.isArray(v) && n < 5 ? v.slice(0, 300).map(q => plain(q, n + 1)) : v && typeof v === 'object' && n < 5 ? Object.fromEntries(Object.entries(v).slice(0, 40).filter(([k]) => k !== '__proto__').map(([k, q]) => [str(k, 10), plain(q, n + 1)])) : 0;
  const layers = (Array.isArray(d.layers) ? d.layers : []).slice(0, 200).filter(l => l && (im(l.blob) || im(l.src) || l.adj || l.text || l.shape || l.veil && im(l.mask))).map(l => ({ name: str(l.name, 120), on: l.on !== false, op: f(l.op, 1, 0, 1), mode: MODE.test(l.mode) ? l.mode : 'source-over', lock: ['alpha', 'pos', 'all'].includes(l.lock) ? l.lock : '', clip: !!l.clip, ink: l.ink !== false, guide: !!l.guide, ...(l.ground ? { ground: true } : {}), ...(l.ref ? { ref: true } : {}), x: f(l.x, 0, -9000, 9000), y: f(l.y, 0, -9000, 9000), m: nums(l.m, 6) ? l.m : null, ...(im(l.blob) ? { blob: l.blob } : {}), ...(im(l.src) && nums(l.m, 6) ? { src: l.src } : {}), ...(im(l.mask) ? { mask: l.mask, mx: num(l.mx), my: num(l.my), mon: l.mon !== false, mout: !!l.mout, mdens: f(l.mdens, 1, 0, 1), msoft: f(l.msoft, 0, 0, 2000), mfree: !!l.mfree, ...(im(l.mraw) ? { mraw: l.mraw } : {}) } : {}), ...(Number.isInteger(l.gid) && l.gid > 0 ? { gid: l.gid } : {}), ...(l.veil ? { veil: true } : {}), ...((v => v ? { fx: v } : {})(tidyFx(l.fx))), ...((v => v ? { flt: v, ...(im(l.fmask) && nums(l.fm, 6) ? { fmask: l.fmask, fm: l.fm } : {}) } : {})(tidyFlt(l.flt, { has: m => MODE.test(m) }))), ...((v => v ? { bif: v } : {})(tidyBif(l.bif))), ...(nums(l.m, 6) && im(l.src) || l.text || l.shape ? (v => v ? { warp: v } : {})(tidyWarp(l.warp)) : {}), adj: l.adj && typeof l.adj === 'object' ? { k: str(l.adj.k, 5), p: plain(l.adj.p) } : null,
    text: l.text && nums(l.m, 6) ? { s: str(l.text.s, 500), font: str(l.text.font, 60) || 'Georgia', size: f(l.text.size, 100, 4, 2000), bold: !!l.text.bold, italic: !!l.text.italic, align: ['left', 'center', 'right'].includes(l.text.align) ? l.text.align : 'left', color: COL(l.text.color) || '#0c0c0f', track: f(l.text.track, 0, -100, 500), lead: f(l.text.lead, 1.2, .5, 4), arc: f(l.text.arc, 0, -100, 100) } : null,
    shape: l.shape && nums(l.m, 6) ? { k: ['srect', 'sell', 'sline', 'spoly'].includes(l.shape.k) ? l.shape.k : 'srect', w: f(l.shape.w, 1, 1, 5000), h: f(l.shape.h, 1, 1, 5000), fill: COL(l.shape.fill), stroke: COL(l.shape.stroke), sw: f(l.shape.sw, 4, 1, 200), rad: f(l.shape.rad, 0, 0, 2000), n: Math.round(f(l.shape.n, 5, 3, 32)), star: f(l.shape.star, 0, 0, 95), a: nums(l.shape.a, 2) ? l.shape.a : [0, 0], b: nums(l.shape.b, 2) ? l.shape.b : [0, 0] } : null }));
  if (!layers.length) return null; const groups = Object.fromEntries(Object.entries(d.groups && typeof d.groups === 'object' ? d.groups : {}).filter(([k, g]) => /^[1-9]\d{0,5}$/.test(k) && g && typeof g === 'object').slice(0, 200).map(([k, g]) => [k, { name: str(g.name, 80) || 'Gruppo', on: g.on !== false, op: f(g.op, 1, 0, 1), open: g.open !== false, ...(MODE.test(g.mode) ? { mode: g.mode } : {}), ...((v => v ? { fx: v } : {})(tidyFx(g.fx))), ...(Number.isInteger(g.up) && g.up > 0 ? { up: g.up } : {}) }])), pt = v => nums(v, 2) ? v : null; return { v: 2, w: Math.round(d.w), h: Math.round(d.h), px: f(d.px, 100, 1, 5000), sized: !!d.sized, paper: d.paper !== false, name: str(d.name, 120), act: f(d.act, 0, 0, layers.length - 1) | 0, path: (Array.isArray(d.path) ? d.path : []).slice(0, 500).filter(s => s && Array.isArray(s.p)).map(s => ({ closed: !!s.closed, p: s.p.slice(0, 5000).filter(q => q && Number.isFinite(q.x) && Number.isFinite(q.y)).map(q => ({ x: q.x, y: q.y, i: pt(q.i), o: pt(q.o) })) })).filter(s => s.p.length), guides: { x: (Array.isArray(d.guides?.x) ? d.guides.x : []).filter(Number.isFinite).slice(0, 100), y: (Array.isArray(d.guides?.y) ? d.guides.y : []).filter(Number.isFinite).slice(0, 100) }, ...((v => v ? { axis: v } : {})(tidyAxis(d.axis))), ...(L => L.length ? { picks: L } : {})((Array.isArray(d.picks) ? d.picks : []).filter(p => p && im(p.blob)).slice(0, 12).map(p => ({ name: str(p.name, 40) || 'Selezione', blob: p.blob }))), ...(Object.keys(groups).length ? { groups } : {}), layers };
}
/** Cartelle della raccolta lette da file. */
export const tidyFolders = l => (Array.isArray(l) ? l : []).slice(0, 500).filter(f => f && /^d[a-z0-9]+$/.test(f.id) && str(f.name, 80)).map(f => ({ id: f.id, name: str(f.name, 80) }));
const home = s => ({ ...(['ai', 'edit', 'hand', 'file'].includes(s.src) ? { src: s.src } : {}), dir: /^d[a-z0-9]+$/.test(s.dir) ? s.dir : null });
/** Stencil letto da file, portato alla forma attesa; null se manca l'immagine. */
export function tidyStencil(s) {
  if (!s || !(s.blob instanceof Blob) || !/^s[a-z0-9]+$/.test(s.id)) return null; const f = (v, d, a, b) => Math.min(b, Math.max(a, num(v, d))), d = s.doc || {}, two = tidyDoc(d); if (two) return { id: s.id, name: str(s.name, 120) || 'Stencil', at: num(s.at, Date.now()), px: s.px > 0 ? s.px : null, ...home(s), blob: s.blob, doc: two };
  const layers = (Array.isArray(d.layers) ? d.layers : []).filter(l => l && l.blob instanceof Blob).map(l => ({ blob: l.blob, name: str(l.name, 120), x: f(l.x, 800, -4000, 6000), y: f(l.y, 800, -4000, 6000), s: f(l.s, 1, .01, 50), r: num(l.r), flip: !!l.flip, op: f(l.op, 1, 0, 1), on: l.on !== false, free: !!l.free, svg: null, fx: { mode: ['orig', 'lines', 'black'].includes(l.fx?.mode) ? l.fx.mode : 'orig', det: f(l.fx?.det, .5, 0, 1), thick: f(l.fx?.thick, 0, -4, 8) } }));
  return { id: s.id, name: str(s.name, 120) || 'Stencil', at: num(s.at, Date.now()), ...home(s), blob: s.blob, doc: { name: str(s.name, 120), id: s.id, sel: Math.min(num(d.sel, 0), layers.length - 1), layers: layers.length ? layers : [{ blob: s.blob, name: str(s.name, 120), x: 800, y: 800, s: 1, r: 0, flip: false, op: 1, on: true, free: false, svg: null, fx: { mode: 'orig', det: .5, thick: 0 } }] } };
}
/** Chat letta da file, portata alla forma attesa; null se non c'e' niente da mostrare. */
/** Le altre versioni di un disegno: { vers, v }, con un posto vuoto per quella in vista. Capisce anche il vecchio "originale". */
const sid = q => /^s[a-z0-9]+$/.test(q.sid) ? { sid: q.sid } : {};
function tidyVers(m) {
  const l = m.orig?.img instanceof Blob ? [m.orig, null] : Array.isArray(m.vers) ? m.vers.slice(0, 200) : [], now = m.orig?.img instanceof Blob ? 1 : m.v, vers = []; let v = -1; if (!(Number.isInteger(now) && now >= 0 && now < l.length)) return {};
  l.forEach((q, i) => { if (i === now) { v = vers.push(null) - 1; } else if (q?.img instanceof Blob) { const doc = tidyDoc(q.doc); vers.push({ img: q.img, ...(q.cm > 0 && q.cm <= 100 ? { cm: q.cm } : {}), ...(doc ? { doc } : {}), ...sid(q) }); } }); return vers.length > 1 ? { vers, v } : {};
}
export function tidyChat(c) {
  if (!c || !/^c[a-z0-9]+$/.test(c.id) || !Array.isArray(c.msgs)) return null; const im = b => b instanceof Blob, key = v => /^[a-z0-9]{1,20}$/.test(v) ? v : null;
  const msgs = c.msgs.filter(m => m && key(m.id) && ['me', 'ai', 'hand'].includes(m.who)).map(m => ({ id: m.id, who: m.who, at: num(m.at, Date.now()), text: str(m.text), ...(m.who === 'me' ? { pics: (Array.isArray(m.pics) ? m.pics : []).filter(p => p && im(p.blob)).slice(0, 8).map(p => ({ blob: p.blob, name: str(p.name, 60) })), base: key(m.base), o: { styles: (Array.isArray(m.o?.styles) ? m.o.styles : []).filter(i => Number.isInteger(i) && i >= 0 && i < 9).slice(0, 2), ratio: /^\d+:\d+$/.test(m.o?.ratio) ? m.o.ratio : 'auto', size: m.o?.size === '1K' ? '1K' : '2K' } } : { to: key(m.to), name: str(m.name, 120), cm: m.cm > 0 && m.cm <= 100 ? m.cm : null, ...(im(m.img) ? { img: m.img } : {}), ...(im(m.img) && tidyDoc(m.doc) ? { doc: tidyDoc(m.doc) } : {}), ...(im(m.img) ? { ...tidyVers(m), ...sid(m), ...(['ai', 'edit', 'hand', 'file'].includes(m.src) ? { src: m.src } : {}) } : {}), ...(m.err ? { err: str(m.err, 300) } : {}), ...(m.who === 'hand' ? { kept: true } : {}) }) })).filter(m => m.who === 'me' || m.img || m.err || m.text);
  if (!msgs.length) return null; return { id: c.id, title: str(c.title, 80) || 'Chat', at: num(c.at, Date.now()), cur: msgs.some(m => m.id === c.cur && m.img) ? c.cur : null, msgs };
}
/** Importa senza mai sovrascrivere: se il progetto c'e' gia' ed e' diverso ne crea una copia. Ritorna { added, same, bad }. */
export async function importFile(file, parts) {
  let j; try { j = JSON.parse(await file.text()); } catch { throw new Error('Questo file non è un progetto o un backup di Calco.'); }
  if (!j || j.app !== 'prova-tatuaggio' || !Array.isArray(j.projects)) throw new Error('Questo file non è un progetto o un backup di Calco.'); const n = { added: 0, same: 0, bad: 0, stencils: 0, chats: 0, last: null };
  { const have = await blob('lib/folders') || [], more = tidyFolders(j.folders).filter(f => !have.some(h => h.id === f.id)); if (more.length) await put('lib/folders', [...have, ...more].sort((a, b) => a.name.localeCompare(b.name, 'it'))); }
  for (const e of Array.isArray(j.stencils) ? j.stencils : []) try { const s = tidyStencil(unpack(e)); if (s && !await blob('stencil/' + s.id)) { await put('stencil/' + s.id, s); n.stencils++; } } catch (x) { console.warn('Stencil saltato', x); }
  for (const e of Array.isArray(j.chats) ? j.chats : []) try { const c = tidyChat(unpack(e)); if (c && !await blob('chat/' + c.id)) { await puts({ ['chat/' + c.id]: c, ['chats/' + c.id]: { id: c.id, title: c.title, at: c.at, find: c.msgs.filter(m => m.who === 'me').map(m => m.text).join(' ').slice(0, 3000) } }); n.chats++; } } catch (x) { console.warn('Chat saltata', x); }
  for (const e of j.projects) try {
    const { p: q, b } = unpack(e), p = tidyProject(q, parts), old = p.id && await get(p.id); if (old && old.updated === p.updated) { n.same++; continue; }
    if (old || !/^p[a-z0-9]+$/.test(p.id)) { p.id = newId(); p.title = (p.title || 'Senza titolo') + ' (importato)'; }
    const out = {}; if (b.photo instanceof Blob) out[p.id + '/photo'] = b.photo; if (b.scan && b.scan.mask instanceof Uint8Array && b.scan.kind instanceof Uint8Array) out[p.id + '/scan'] = b.scan;
    for (const a of p.arts) if (a.sample === undefined) { const f = b['art/' + a.id]; if (f instanceof Blob) out[p.id + '/art/' + a.id] = f; else throw new Error('stencil mancante'); }
    await write(p, out); n.added++; n.last = p.id;
  } catch (x) { console.warn('Progetto saltato', x); n.bad++; }
  return n;
}
