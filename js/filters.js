// Filtri modificabili dopo: il livello tiene i suoi pixel e una lista di filtri, rifatti ogni volta che qualcosa cambia.
// flt: { L: [{ k, p, on, op, mode }], hid, mask: { c, m }, lm }. lm: dove sta sul foglio il riferimento delle griglie di Fluidifica; segue il livello come la maschera. Non si cambia mai sul posto: ogni modifica ne fa uno nuovo.
import * as P from './pixels.js';
import * as LQ from './liquid.js';
import { mul } from './bezier.js';
import { stencil } from './stencil.js';
import { onPixels } from './plans.js';
import { ready, loaded } from './face.js';
import { canvas } from './designs.js';
const { clamp } = P, cpu = (w, h) => { const c = canvas(w, h); c.x = c.getContext('2d', { willReadFrequently: true }); return c; };
const LINE = [['det', 'Dettaglio', 0, 1, .5, .02], ['thick', 'Spessore', -4, 8, 0, .5]], STEN = { lines: 'Solo linee', black: 'Nero pieno', dots: 'Puntinato', orig: 'Spessore delle linee' };
const vals = L => Object.fromEntries(L.map(q => [q[0], q[4]]));
/** Tutti i filtri per chiave: f.gauss, a.lev, s.lines. list: cursori; ink: si fa sul bianco della carta; pad(p): quanto esce dal disegno; px: valori in pixel; u: unita' dello stencil; ready: cosa scaricare prima di usarlo. */
export const KIND = Object.fromEntries([
  ...Object.entries(P.FILTERS).map(([k, f]) => ['f.' + k, { name: f.name, list: f.p, start: () => vals(f.p), run: f.run, ink: !/gauss|noise/.test(k), pad: p => k === 'gauss' ? Math.ceil(p.r * 3) + 2 : 4, px: { gauss: ['r'], unsharp: ['r'], median: ['r'], specks: ['n'] }[k] || [] }]),
  ...Object.entries(P.ADJ).map(([k, a]) => ['a.' + k, { name: a.name, list: a.p, curve: a.init && k, start: () => P.start(k), run: (d, w, h, p) => P.adjust(d, k, p), ink: true, pad: () => 0, px: [], tone: true }]),
  ['s.plan', { name: 'Stencil da tatuare', list: [['cm', 'Largo sulla pelle, in cm', 2, 60, 12, 1], ['shades', 'Ombre segnate', 0, 3, 3, 1]], start: () => ({ cm: 12, shades: 3 }), run: (d, w, h, p) => onPixels(d, w, h, p), ink: false, pad: () => 8, px: [], ready }],
  ...Object.entries(STEN).map(([k, name]) => { const list = k === 'orig' ? LINE.slice(1) : LINE; return ['s.' + k, { name, list, start: () => ({ det: .5, thick: k === 'orig' ? 2 : 0 }), run: (d, w, h, p) => { stencil(d, w, h, { mode: k, det: p.det ?? .5, thick: p.thick || 0, u: p.u }); }, ink: false, pad: p => Math.ceil(12 + 3 * Math.abs(p.thick || 0) * (p.u || 1)), px: ['u'] }]; }),
  ['l.liq', { name: 'Fluidifica', list: [], start: LQ.blank, run: (d, w, h, p, M) => LQ.bend(d, w, h, p, mul(M, p.m)), ink: false, pad: () => 0, px: [], mesh: true }]
]);
export const ONE = [1, 0, 0, 1, 0, 0], meshy = f => !!f?.L.some(q => KIND[q.k].mesh);
export const live = f => !!f && !f.hid && f.L.some(q => q.on && q.op > 0);

/* ---------- valori salvati ---------- */
const CH = ['rgb', 'r', 'g', 'b'];
function values(k, p) {
  const K = KIND[k]; if (K.mesh) return LQ.tidyMesh(p) || K.start(); const o = K.start(); if (!p || typeof p !== 'object') return o;
  if (K.curve) { for (const c of CH) { const q = p.ch?.[c]; if (K.curve === 'cur') { const L = (Array.isArray(q) ? q : []).filter(a => Array.isArray(a) && a.length === 2 && a.every(Number.isFinite)).slice(0, 40).map(a => a.map(v => clamp(v, 0, 255))); if (L.length > 1) o.ch[c] = L; } else for (const n in o.ch[c]) if (Number.isFinite(q?.[n])) o.ch[c][n] = n === 'g' ? clamp(q[n], .1, 9.99) : clamp(q[n], 0, 255); } return o; }
  for (const [n, , a, b, , t] of K.list) if (t === 'color') { if (/^#[0-9a-f]{6}$/i.test(p[n])) o[n] = p[n]; } else if (Number.isFinite(p[n])) o[n] = clamp(p[n], a, b); if (K.px.includes('u') && p.u > 0) o.u = clamp(p.u, .05, 20); return o;
}
/** Legge filtri salvati, scartando quello che non torna. modes: metodi di fusione ammessi. */
export function tidyFlt(f, modes) { if (!f || !Array.isArray(f.L)) return null; for (const q of f.L) KIND[q?.k]?.ready?.(); return { L: f.L.filter(q => q && KIND[q.k]).slice(0, 40).map(q => ({ k: q.k, p: values(q.k, q.p), on: q.on !== false, op: Number.isFinite(q.op) ? clamp(q.op, 0, 1) : 1, mode: typeof q.mode === 'string' && (!modes || modes.has(q.mode)) ? q.mode : 'source-over' })), ...(f.hid ? { hid: true } : {}), ...(Array.isArray(f.lm) && f.lm.length === 6 && f.lm.every(Number.isFinite) && Math.abs(f.lm[0] * f.lm[3] - f.lm[1] * f.lm[2]) > 1e-9 ? { lm: [...f.lm] } : {}) }; }
/** Il foglio cambia grandezza: le misure in pixel crescono con lui, e la maschera lo segue. */
export const turnFlt = (f, m) => { if (!f) return f; const s = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])); return { ...carryFlt(f, m), L: Math.abs(s - 1) < 1e-6 ? f.L : f.L.map(q => { const K = KIND[q.k], p = { ...q.p }; for (const n of K.px) if (p[n]) { const r = K.list.find(z => z[0] === n); p[n] = r ? clamp(r[5] ? p[n] * s : Math.round(p[n] * s), r[2], r[3]) : p[n] * s; } return { ...q, p }; }) }; };
/** La maschera dei filtri e le griglie di Fluidifica seguono il livello. */
export const carryFlt = (f, m) => f?.mask || f?.lm ? { ...f, ...(f.mask ? { mask: { ...f.mask, m: mul(m, f.mask.m) } } : {}), ...(f.lm ? { lm: mul(m, f.lm) } : {}) } : f;

/* ---------- calcolo ---------- */
/** Un filtro sui pixel d, con la sua opacita' e la sua fusione. */
function step(d, w, h, q, ink, M) {
  const K = KIND[q.k], was = q.op < 1 || q.mode !== 'source-over' ? Uint8ClampedArray.from(d) : null, on = K.ink && ink; if (on) P.onWhite(d); K.run(d, w, h, q.p, M); if (on) P.unwhite(d); if (!was) return;
  if (q.mode === 'source-over') { for (let i = 0; i < d.length; i += 4) { const a0 = was[i + 3], a1 = d[i + 3], a = a0 + (a1 - a0) * q.op; for (let c = 0; c < 3; c++) d[i + c] = a ? (was[i + c] * a0 * (1 - q.op) + d[i + c] * a1 * q.op) / a : 0; d[i + 3] = a; } return; }
  const a = cpu(w, h), b = cpu(w, h); a.x.putImageData(new ImageData(was, w, h), 0, 0); b.x.putImageData(new ImageData(Uint8ClampedArray.from(d), w, h), 0, 0); a.x.globalAlpha = q.op; a.x.globalCompositeOperation = q.mode; a.x.drawImage(b, 0, 0); d.set(a.x.getImageData(0, 0, w, h).data);
}
/** Un tono che colora anche la carta (per esempio Inverti) riempie tutto il foglio, non solo il disegno. */
const floods = q => { if (!KIND[q.k].tone) return false; const d = new Uint8ClampedArray([0, 0, 0, 0]); step(d, 1, 1, q, true); return d[3] > 0; };
/** Il disegno c coi filtri. box: dove ci sono segni, in pixel di c; sheet: il foglio visto da c. Ritorna { cv, x, y }, il posto rispetto a c. */
export function run(c, box, f, sheet, ink) {
  const L = f.L.filter(q => q.on && q.op > 0), LM = mul([1, 0, 0, 1, sheet.x0, sheet.y0], f.lm || ONE); let b = box && { ...box };
  if (b) for (const q of L) { let n = KIND[q.k].pad(q.p), z = null; if (KIND[q.k].mesh) { const M = mul(LM, q.p.m); n = Math.ceil(LQ.reach(q.p) * Math.max(Math.hypot(M[0], M[1]), Math.hypot(M[2], M[3]))) + 1; z = LQ.span(q.p, M); } const g = { x0: b.x0 - n, y0: b.y0 - n, x1: b.x1 + n, y1: b.y1 + n }; b = z ? { x0: Math.min(b.x0, Math.max(g.x0, z.x0)), y0: Math.min(b.y0, Math.max(g.y0, z.y0)), x1: Math.max(b.x1, Math.min(g.x1, z.x1)), y1: Math.max(b.y1, Math.min(g.y1, z.y1)) } : g; } // Fluidifica porta il disegno fuori solo dove arriva la sua griglia
  if (ink && L.some(floods)) b = b ? { x0: Math.min(b.x0, sheet.x0), y0: Math.min(b.y0, sheet.y0), x1: Math.max(b.x1, sheet.x1), y1: Math.max(b.y1, sheet.y1) } : sheet; if (!b) return { cv: c, x: 0, y: 0 };
  const w = b.x1 - b.x0, h = b.y1 - b.y0, o = cpu(w, h); o.x.drawImage(c, -b.x0, -b.y0); const im = o.x.getImageData(0, 0, w, h), was = f.mask && Uint8ClampedArray.from(im.data); for (const q of L) step(im.data, w, h, q, ink, mul([1, 0, 0, 1, -b.x0, -b.y0], LM));
  if (was) { const m = cpu(w, h), d = im.data; m.x.setTransform(...mul([1, 0, 0, 1, sheet.x0 - b.x0, sheet.y0 - b.y0], f.mask.m)); m.x.drawImage(f.mask.c, 0, 0); const M = m.x.getImageData(0, 0, w, h).data; for (let i = 0; i < d.length; i += 4) { const v = M[i + 3] / 255; if (v === 1) continue; const a0 = was[i + 3], a1 = d[i + 3], a = a0 + (a1 - a0) * v; for (let c0 = 0; c0 < 3; c0++) d[i + c0] = a ? (was[i + c0] * a0 * (1 - v) + d[i + c0] * a1 * v) / a : 0; d[i + 3] = a; } }
  o.x.putImageData(im, 0, 0); return { cv: o, x: b.x0, y: b.y0 };
}
/** Gli ultimi risultati, per non rifarli se non e' cambiato niente (annulla e ripeti compresi). */
export function memo(max = 48e6) {
  let L = []; return (l, D) => {
    const s = l.s, f = l.flt, sheet = { x0: -l.x, y0: -l.y, x1: D.w - l.x, y1: D.h - l.y }, wide = l.ink && f.L.some(q => q.on && floods(q)), key = [l.ink, f.mask ? [f.mask.m[4] - l.x, f.mask.m[5] - l.y, ...f.mask.m.slice(0, 4)] : '', meshy(f) ? ((m = f.lm || ONE) => [m[4] - l.x, m[5] - l.y, ...m.slice(0, 4)])() : '', wide ? [l.x, l.y, D.w, D.h] : '', f.L.some(q => KIND[q.k].ready) && loaded()].join();
    let q = L.find(z => z.t === s.tiles && z.f === f.L && z.c === f.mask?.c && z.key === key); if (q) { L = [q, ...L.filter(z => z !== q)]; return q.r; }
    q = { t: s.tiles, f: f.L, c: f.mask?.c, key, r: run(s.cv, s.box(true), f, sheet, l.ink) }; L.unshift(q); let n = 0; L = L.filter((z, i) => { n += z.r.cv.width * z.r.cv.height; return !i || n < max && i < 12; }); return q.r;
  };
}
