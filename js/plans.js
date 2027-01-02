// Le mappe stencil dei disegni, fatte una volta per disegno e per misura: servono sulla pelle e in stampa.
import { plan, trace, scaleFor } from './plan.js';
import { faces, loaded } from './face.js';
import { calc } from './calc.js';
import { canvas } from './designs.js';
const all = new WeakMap(), STEP = Math.log(1.12), bucket = cm => Math.round(Math.log(Math.max(.5, cm)) / STEP);
/** Il disegno alla grandezza giusta per essere letto. cm: larghezza sulla pelle. */
function shrink(cv, cm) { const mm = cm * 10, q = scaleFor(mm * Math.max(1, cv.height / cv.width)), w = Math.max(4, Math.round(mm * q)), h = Math.max(4, Math.round(w * cv.height / cv.width)), c = canvas(w, h), x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(cv, 0, 0, w, h); return { px: x.getImageData(0, 0, w, h).data, w, h, q }; }
/** La mappa se e' pronta, altrimenti quella della misura piu' vicina o niente. Torna { P, w, h, q, b }. */
export function planOf(cv, cm, exact = false) { const M = all.get(cv), b = bucket(cm); if (!M) return null; const e = M.get(b); if (e?.P) return e; if (exact) return null; let best = null; for (const o of M.values()) if (o.P && (!best || Math.abs(o.b - b) < Math.abs(best.b - b))) best = o; return best; }
/** Prepara la mappa; torna quando c'e'. */
export function makePlan(cv, cm) {
  let M = all.get(cv); if (!M) all.set(cv, M = new Map()); const b = bucket(cm), was = M.get(b); if (was) return was.job; for (const k of M.keys()) { if (M.size < 4) break; if (M.get(k).P) M.delete(k); }
  const e = { b }, s = shrink(cv, Math.exp(b * STEP)); M.set(b, e); Object.assign(e, { w: s.w, h: s.h, q: s.q }); return e.job = calc('plan', s, [s.px.buffer]).then(P => { e.P = P; return e; }, x => { M.delete(b); console.warn('Stencil', x); return null; });
}
/** La mappa disegnata, larga circa W pixel. Un disegno che e' gia' uno stencil resta com'e'. */
export function inked(e, cv, W, color) { if (e.P.same) return cv; const k = W / e.w, c = canvas(W, e.h * k); trace(c.getContext('2d'), e.P, k, e.q, color); return c; }
/** Solo lo scuro di un disegno, come inchiostro su niente: il bianco pieno dentro le forme non si trasferisce. */
export function dark(cv, max) { const k = Math.min(1, max / Math.max(cv.width, cv.height)), c = canvas(cv.width * k, cv.height * k), x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(cv, 0, 0, c.width, c.height); const m = x.getImageData(0, 0, c.width, c.height), d = m.data; for (let i = 0; i < d.length; i += 4) { const l = (d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11) / 255; d[i + 3] *= Math.min(1, Math.max(0, (.95 - l) / .55)); d[i] = d[i + 1] = d[i + 2] = 0; } x.putImageData(m, 0, 0); return c; }
let seen = null; /** I volti dell'ultimo disegno, tenuti da parte: muovendo un cursore non cambiano. */
function facesOf({ px, w, h }) { if (!loaded()) return []; let k = w * 7919 + h; for (let i = 0; i < px.length; i += 61) k = (k * 31 + px[i]) | 0; if (seen?.k !== k) seen = { k, L: faces(px, w, h) }; return seen.L; }
/** La stessa cosa subito, sui pixel di un foglio: per i filtri dell'editor. */
export function onPixels(d, w, h, { cm, shades }) {
  let x0 = w, x1 = -1; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; } if (x1 < x0) return;
  const c = canvas(w, h), g = c.getContext('2d', { willReadFrequently: true }); g.putImageData(new ImageData(Uint8ClampedArray.from(d), w, h), 0, 0); const s = shrink(c, cm * w / (x1 - x0 + 1)), P = plan(s.px, s.w, s.h, s.q, { shades, redo: true, faces: () => facesOf(s) }); g.clearRect(0, 0, w, h); trace(g, P, w / s.w, s.q); d.set(g.getImageData(0, 0, w, h).data);
}
