// Il documento dell'editor: livelli, maschere, selezione, cronologia e composizione. Ogni superficie si conserva a tessere:
// un passo della cronologia pesa solo per i pezzi cambiati, quindi si torna indietro di tanto senza riempire la memoria.
import { canvas } from './designs.js';
import { stencil } from './stencil.js';
import * as P from './pixels.js';
import * as B from './bezier.js';
import { moved, shapeFn, stretch } from './warp.js';
import { above, dress, lit, outer, reach, scaleFx, tidyFx } from './fx.js';
import { carryFlt, live as filtered, memo, tidyFlt, turnFlt } from './filters.js';
import { gather, prune, chain, inside, under } from './layers.js';
import { moved as turned, tidyAxis } from './symmetry.js';
import { PASS, tidyBif, sieve, sift, soften, spill, gridded } from './blend.js';
const T = 256, cpu = (w, h) => { const c = canvas(w, h); c.x = c.getContext('2d', { willReadFrequently: true }); c.x.imageSmoothingQuality = 'high'; return c; };
export { cpu };
export const MODES = [['source-over', 'Normale'], ['darken', 'Scurisci'], ['multiply', 'Moltiplica'], ['color-burn', 'Colore brucia'], ['lighten', 'Schiarisci'], ['screen', 'Scolora'], ['color-dodge', 'Colore scherma'], ['lighter', 'Scherma lineare (aggiungi)'], ['overlay', 'Sovrapponi'], ['soft-light', 'Luce soffusa'], ['hard-light', 'Luce intensa'], ['difference', 'Differenza'], ['exclusion', 'Esclusione'], ['hue', 'Tonalità'], ['saturation', 'Saturazione'], ['color', 'Colore'], ['luminosity', 'Luminosità']];
const OKMODE = new Set(MODES.map(m => m[0]));

/** Una tela con la sua copia a tessere. dirty: riquadro cambiato dall'ultimo passo, true se tutta. */
export class Surface {
  constructor(w, h, src) { this.cv = cpu(w, h); this.w = this.cv.width; this.h = this.cv.height; this.tiles = null; this.dirty = true; if (src) this.cv.x.drawImage(src, 0, 0); }
  get x() { return this.cv.x; }
  touch(x0 = 0, y0 = 0, x1 = this.w, y1 = this.h) { x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(this.w, Math.ceil(x1)); y1 = Math.min(this.h, Math.ceil(y1)); if (x1 <= x0 || y1 <= y0 || this.dirty === true) return; const d = this.dirty; this.dirty = d ? { x0: Math.min(d.x0, x0), y0: Math.min(d.y0, y0), x1: Math.max(d.x1, x1), y1: Math.max(d.y1, y1) } : { x0, y0, x1, y1 }; }
  /** Fissa le tessere cambiate. Ritorna i byte nuovi. */
  freeze() {
    if (!this.dirty) return 0; const cols = Math.ceil(this.w / T), rows = Math.ceil(this.h / T), d = this.dirty === true || !this.tiles ? { x0: 0, y0: 0, x1: this.w, y1: this.h } : this.dirty, L = this.tiles && this.dirty !== true ? [...this.tiles.l] : new Array(cols * rows).fill(null); let n = 0;
    for (let j = Math.floor(d.y0 / T); j < Math.ceil(d.y1 / T); j++) for (let i = Math.floor(d.x0 / T); i < Math.ceil(d.x1 / T); i++) { const t = this.x.getImageData(i * T, j * T, Math.min(T, this.w - i * T), Math.min(T, this.h - j * T)), u = new Uint32Array(t.data.buffer); L[j * cols + i] = u.some(v => v) ? t : null; if (L[j * cols + i]) n += t.data.length; }
    this.tiles = { w: this.w, h: this.h, cols, l: L }; this.dirty = null; return n;
  }
  /** Riporta la tela a una versione precedente, ridisegnando solo le tessere diverse. */
  back(t) { const same = this.tiles && this.tiles.w === t.w && this.tiles.h === t.h && this.w === t.w && this.h === t.h, d = this.dirty; if (!same) { this.cv.width = this.w = t.w; this.cv.height = this.h = t.h; this.x.imageSmoothingQuality = 'high'; } t.l.forEach((q, k) => { const i = k % t.cols, j = (k / t.cols) | 0, wet = d === true || d && i * T < d.x1 && (i + 1) * T > d.x0 && j * T < d.y1 && (j + 1) * T > d.y0; if (same && !wet && this.tiles.l[k] === q) return; if (q) this.x.putImageData(q, i * T, j * T); else this.x.clearRect(i * T, j * T, T, T); }); this.tiles = t; this.dirty = null; return this; }
  static of(t) { const s = new Surface(t.w, t.h); s.dirty = true; return s.back(t); }
  /** Riquadro che contiene i segni: grosso, a tessere, oppure esatto. */
  box(exact) { if (this.dirty) this.freeze(); let b = null; const t = this.tiles; t.l.forEach((q, k) => { if (!q) return; const x = k % t.cols * T, y = ((k / t.cols) | 0) * T; b = b ? { x0: Math.min(b.x0, x), y0: Math.min(b.y0, y), x1: Math.max(b.x1, x + q.width), y1: Math.max(b.y1, y + q.height) } : { x0: x, y0: y, x1: x + q.width, y1: y + q.height }; }); if (!b || !exact) return b; const d = this.x.getImageData(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0).data, m = new Uint8Array(d.length / 4); for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3]; const e = P.boxOf(m, b.x1 - b.x0, b.y1 - b.y0, 8); return e && { x0: e.x0 + b.x0, y0: e.y0 + b.y0, x1: e.x1 + b.x0, y1: e.y1 + b.y0 }; }
}

let nid = 1; const uid = () => nid++;
const META = ['id', 'name', 'on', 'op', 'mode', 'lock', 'clip', 'ink', 'guide', 'x', 'y', 'adj', 'text', 'shape', 'm', 'src', 'ground', 'warp', 'gid', 'fx', 'flt', 'bif', 'veil', 'ref'];
/** La maschera di un gruppo sta su un livello suo, trattato come una regolazione che non cambia niente. */
export const VEIL = { k: 'veil', p: {} };
export const FULL = d => ({ x0: 0, y0: 0, x1: d.w, y1: d.h });
export const join = (a, b) => !a ? b : !b ? a : { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) };

export class Doc {
  constructor(w, h, { px = 100, sized = false, paper = true, name = '' } = {}) {
    Object.assign(this, { w: Math.round(w), h: Math.round(h), px, sized, paper, name, layers: [], act: -1, onMask: false, sel: null, path: [], groups: {}, more: null, guides: { x: [], y: [] }, axis: null, live: null, states: [], at: -1 }); this.comp = cpu(this.w, this.h); this.wet = FULL(this);
  }
  get cur() { return this.layers[this.act] || null; }
  /** I livelli scelti: quello attivo e, finche' resta lui, gli altri scelti insieme. */
  get chosen() { const c = this.cur, m = this.more; return !c ? [] : c.veil ? this.inside(c.gid) : m && m.at === c.id ? this.layers.filter(l => l === c || m.ids.has(l.id)) : [c]; }
  /** Sceglie una lista di livelli; g: e' stato scelto il gruppo intero. */
  choose(L, at = L.at(-1), g = 0) { if (!g) L = L.filter(l => !l.veil || this.inside(l.gid).every(k => L.includes(k))); if (!at || at.veil || !L.includes(at)) at = L.findLast(l => !l.veil); if (!at) return; this.act = this.layers.indexOf(at); this.onMask = false; this.more = L.length > 1 || g ? { at: at.id, ids: new Set(L.map(l => l.id)), g } : null; }
  /** Il gruppo scelto intero, se c'e'. */
  get grp() { const m = this.more, g = this.cur?.veil ? this.cur.gid : m && this.cur?.id === m.at && m.g; return g && this.groups[g] ? g : 0; }
  /** Il livello si vede: acceso, dentro un gruppo acceso. */
  vis(l) { return (l.on || !!l.veil) && chain(this.groups, l.gid).every(g => this.groups[g].on); }
  /** Chi porta gli effetti che si stanno guardando: il gruppo scelto intero o il livello attivo. */
  get worn() { return this.grp ? this.groups[this.grp] : this.cur; }
  /** I livelli dentro un gruppo, anche nei gruppi interni; la maschera di un gruppo. */
  inside(g) { return inside(this.layers, this.groups, g); }
  veilOf(g) { return this.layers.find(l => l.veil && l.gid === g) || null; }
  liv(l) { const v = this.live; return v?.l === l ? v : v?.many?.get(l) || null; }
  /* ---------- livelli ---------- */
  make(o = {}) { return { id: uid(), name: 'Livello', on: true, op: 1, mode: 'source-over', lock: '', clip: false, ink: true, guide: false, gid: 0, x: 0, y: 0, adj: null, text: null, shape: null, m: null, src: null, warp: null, fx: null, flt: null, bif: null, veil: false, ref: false, s: null, mk: null, ...o }; }
  /** Il foglio e' bianco: per la carta, o per la carta sbloccata e diventata livello. Quel bianco non e' disegno. */
  get white() { return this.paper || this.layers.some(l => l.ground && l.on); }
  peel() { const l = this.make({ name: 'Livello 0', ground: true, ink: false }); l.s = new Surface(this.w, this.h); l.s.x.fillStyle = '#fff'; l.s.x.fillRect(0, 0, this.w, this.h); this.layers.unshift(l); this.paper = false; this.act = 0; this.onMask = false; this.soak(); return l; }
  /** Nuovo livello sopra quello attivo, o in cima se non ce n'e' uno scelto; at: posto preciso. src: immagine; m: come sta sul foglio. */
  add(o = {}, src = null, at = this.act < 0 ? this.layers.length : this.cur?.veil ? this.layers.indexOf(this.inside(this.cur.gid).at(-1)) + 1 : this.act + 1) { const l = this.make({ gid: this.cur && (this.cur.veil || this.layers[at - 1] === this.cur) ? this.cur.gid : 0, ...o }); if (src && !l.m) l.m = [1, 0, 0, 1, 0, 0]; if (src) { l.src = src; this.render(l); } else if (!l.adj && !l.text && !l.shape) l.s = new Surface(this.w, this.h); this.layers.splice(at, 0, l); this.act = this.layers.indexOf(l); this.onMask = false; this.soak(); return l; }
  /** Ridisegna un livello che conserva la sua origine (immagine, testo, forma) nella posizione attuale: cosi' si trasforma tante volte senza rovinarsi. */
  render(l) {
    if (!l.src || !l.m) return; if (l.warp) { const { b } = l.warp, r = stretch(B.crop(l.src, b, cpu), moved(shapeFn(l.warp), l.m)); l.s = new Surface(r.cv.width, r.cv.height, r.cv); l.x = r.x; l.y = r.y; return; } const w = l.src.width, h = l.src.height, q = [[0, 0], [w, 0], [w, h], [0, h]].map(p => B.apply(l.m, ...p)), x0 = Math.floor(Math.min(...q.map(p => p[0]))) - 1, y0 = Math.floor(Math.min(...q.map(p => p[1]))) - 1, x1 = Math.ceil(Math.max(...q.map(p => p[0]))) + 1, y1 = Math.ceil(Math.max(...q.map(p => p[1]))) + 1, W = Math.min(6000, Math.max(1, x1 - x0)), H = Math.min(6000, Math.max(1, y1 - y0));
    l.s = new Surface(W, H); l.x = x0; l.y = y0; const k = Math.sqrt(Math.abs(l.m[0] * l.m[3] - l.m[1] * l.m[2])); let src = l.src, m = B.mul([1, 0, 0, 1, -x0, -y0], l.m); if (k < .5) { let c = src, z = 1; while (k * z < .5 && c.width > 2 && c.height > 2) { const o = cpu(c.width / 2, c.height / 2); o.x.drawImage(c, 0, 0, o.width, o.height); c = o; z *= 2; } m = B.mul(m, [src.width / c.width, 0, 0, src.height / c.height, 0, 0]); src = c; } l.s.x.setTransform(...m); l.s.x.drawImage(src, 0, 0); l.s.x.setTransform(1, 0, 0, 1, 0, 0);
  }
  /** Da qui in poi il livello e' fatto di pixel. */
  raster(l) { l.src = l.m = l.text = l.shape = l.warp = null; return l; }
  /** La superficie copre tutto il foglio, cosi' ci si puo' disegnare ovunque. */
  cover(s, l, fill) { const x0 = Math.min(0, l.x), y0 = Math.min(0, l.y), x1 = Math.max(this.w, l.x + s.w), y1 = Math.max(this.h, l.y + s.h); if (x0 === l.x && y0 === l.y && x1 - x0 === s.w && y1 - y0 === s.h) return s; const n = new Surface(x1 - x0, y1 - y0); if (fill) { n.x.fillStyle = '#000'; n.x.fillRect(0, 0, n.w, n.h); n.x.clearRect(l.x - x0, l.y - y0, s.w, s.h); } n.x.drawImage(s.cv, l.x - x0, l.y - y0); l.x = x0; l.y = y0; return n; }
  ready(l) { this.raster(l); l.s = this.cover(l.s, l); return l.s; }
  /* maschera: la tela segna quanto NON si vede, cosi' fuori dai suoi bordi il livello resta visibile. out: fuori dai bordi e' nascosto */
  mask(l, sel, hide) { const s = new Surface(this.w, this.h); if (sel) { const im = s.x.createImageData(this.w, this.h); for (let i = 0; i < sel.length; i++) im.data[i * 4 + 3] = hide ? sel[i] : 255 - sel[i]; s.x.putImageData(im, 0, 0); } else if (hide) { s.x.fillStyle = '#000'; s.x.fillRect(0, 0, s.w, s.h); } l.mk = { s, x: 0, y: 0, on: true, out: !!hide && !sel || !!sel && !hide }; this.soak(l); }
  /** Sposta un livello con la sua maschera. */
  move(l, dx, dy) { l.x += dx; l.y += dy; if (l.m) l.m = B.mul([1, 0, 0, 1, dx, dy], l.m); l.flt = carryFlt(l.flt, [1, 0, 0, 1, dx, dy]); if (l.mk && !l.mk.free) { l.mk.x += dx; l.mk.y += dy; } }
  /* mk.raw: la maschera com'era prima di piegarsi col disegno, nello spazio dell'origine del livello. Vale finche' la maschera piegata non viene ritoccata (of: le sue tessere) */
  foldMask(l, s, c) { s.freeze(); l.mk = { ...l.mk, s, x: 0, y: 0, raw: { c, of: s.tiles } }; }
  rawMask(l) { const k = l.mk, r = k?.raw; return r && l.warp && !k.free && !k.s.dirty && k.s.tiles === r.of ? r.c : null; }
  /** Fa f, che rifa' la maschera insieme al livello, senza perdere quella di partenza. */
  sameRaw(l, f) { const c = this.rawMask(l); f(); if (c && l.mk) { l.mk.s.freeze(); l.mk.raw = { c, of: l.mk.s.tiles }; } }
  readyMask(l) { l.mk.s = this.cover(l.mk.s, l.mk, l.mk.out); return l.mk.s; }
  /** Il disegno del livello come si vede, filtri compresi: { cv, x, y } sul foglio. Mentre un pennello lo cambia sul posto i filtri aspettano. */
  shown(l) { const s = l.s; if (filtered(l.flt)) { if (s.dirty === true || !s.tiles) s.freeze(); if (!s.dirty) { const r = (this.done ||= memo())(l, this); return { cv: r.cv, x: l.x + r.x, y: l.y + r.y }; } } return { cv: s.cv, x: l.x, y: l.y }; }
  area(l) { if (!l || !l.s) return FULL(this); if (filtered(l.flt)) { const q = this.shown(l); if (q.cv !== l.s.cv) return { x0: q.x, y0: q.y, x1: q.x + q.cv.width, y1: q.y + q.cv.height }; } const b = l.s.box(); return b && { x0: b.x0 + l.x, y0: b.y0 + l.y, x1: b.x1 + l.x, y1: b.y1 + l.y }; }
  /** Il riquadro da ricomporre. */
  soak(b) { b = !b || b.id ? FULL(this) : b; this.wet = join(this.wet, { x0: Math.max(0, Math.floor(b.x0)), y0: Math.max(0, Math.floor(b.y0)), x1: Math.min(this.w, Math.ceil(b.x1)), y1: Math.min(this.h, Math.ceil(b.y1)) }); }

  /* ---------- cronologia ---------- */
  snap(name) { return { name, w: this.w, h: this.h, px: this.px, sized: this.sized, paper: this.paper, act: this.act, onMask: this.onMask, sel: this.sel, path: this.path, guides: this.guides, axis: this.axis, groups: this.groups, layers: this.layers.map(l => { const o = {}; for (const k of META) o[k] = l[k]; o.lock = l.lock; o.t = l.s?.tiles || null; o.k = l.mk ? { ...l.mk, s: null, t: l.mk.s.tiles } : null; return o; }) }; }
  /** Chiude un passo. Le modifiche ai livelli fatte finora diventano annullabili insieme. */
  commit(name) { this.trial = null; const c = this.cur, G0 = prune(this.layers, this.groups), L = gather(this.layers.filter(l => !l.veil || l.mk && G0[l.gid]), G0); if (L.length !== this.layers.length || L.some((l, i) => l !== this.layers[i])) { const i = this.act; this.layers = L; if (c) this.act = L.includes(c) ? L.indexOf(c) : Math.min(i, L.length - 1); this.soak(); } if (this.cur?.veil && !this.onMask) { const g = this.cur.gid, M = this.inside(g); this.choose(M, null, g); } this.groups = G0; let n = 0; for (const l of this.layers) { if (l.s) n += l.s.freeze(); if (l.mk) n += l.mk.s.freeze(); } const s = this.snap(name), was = this.states[this.at]; s.size = n + (s.sel && s.sel !== was?.sel ? s.sel.length : 0); this.states.length = this.at + 1; this.states.push(s); const max = (globalThis.navigator?.deviceMemory || 4) < 4 ? 120e6 : 380e6; let k = 0; for (let i = this.states.length - 1, sum = 0; i >= 0; i--) { sum += this.states[i].size; if ((sum > max && this.states.length - i > 6) || this.states.length - i > 80) { k = i + 1; break; } } if (k) this.states.splice(0, k); this.at = this.states.length - 1; this.stamp = (this.stamp || 0) + 1; return s; }
  /** Cambi veloci e ripetuti sullo stesso comando (un cursore, le frecce) valgono un passo solo. */
  tweak(name, key) { const s = this.states[this.at]; if (s?.key === key && this.at === this.states.length - 1 && this.at > 0 && Date.now() - s.when < 1500) { this.at--; } this.commit(name); Object.assign(this.states[this.at], { key, when: Date.now() }); }
  go(i) {
    if (i < 0 || i >= this.states.length) return false; const s = this.states[i], live = new Map(this.layers.map(l => [l.id, l])), size = s.w !== this.w || s.h !== this.h; this.live = null; this.trial = null; this.float = null; Object.assign(this, { w: s.w, h: s.h, px: s.px, sized: s.sized, paper: s.paper, act: s.act, onMask: s.onMask, sel: s.sel, path: s.path, guides: s.guides, axis: s.axis || null, groups: s.groups || {} });
    this.layers = s.layers.map(o => { const l = live.get(o.id) || { s: null, mk: null }; for (const k of META) l[k] = o[k]; l.s = o.t ? (l.s ? l.s.back(o.t) : Surface.of(o.t)) : null; l.mk = o.k ? { ...o.k, t: undefined, s: l.mk ? l.mk.s.back(o.k.t) : Surface.of(o.k.t) } : null; return l; }); this.at = i; this.stamp = (this.stamp || 0) + 1; if (size) this.resized(); this.soak(); return true;
  }
  undo() { return this.go(this.at - 1); } redo() { return this.go(this.at + 1); }
  resized() { this.comp = cpu(this.w, this.h); this.tmp = null; this.wet = FULL(this); }

  /* ---------- composizione ---------- */
  buf(k) { this.tmp ||= {}; const c = this.tmp[k]; return c && c.width === this.w && c.height === this.h ? c : this.tmp[k] = cpu(this.w, this.h); }
  /** Il livello com'e' adesso (tratto in corso, maschera) dentro il riquadro b, sulla tela k. */
  solo(l, b, k) {
    const c = this.buf(k), x = c.x; x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.beginPath(); x.rect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); x.clip(); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.clearRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); const L = this.liv(l); if (!L?.replace && l.s) { const q = this.shown(l); part(x, q.cv, q.x, q.y, b); } if (L && !L.mask) { x.save(); L.draw(x, b); x.restore(); }
    if (l.mk?.on && l.mk.soft > 0) { const m = this.hide(l, b, 'mask'); x.globalAlpha = l.mk.dens ?? 1; x.globalCompositeOperation = 'destination-out'; part(x, m, 0, 0, b); }
    else if (l.mk?.on) { let m = l.mk.s.cv, mx = l.mk.x, my = l.mk.y; if (L?.mask) { const q = this.buf('mask'), y = q.x; y.save(); y.beginPath(); y.rect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); y.clip(); y.clearRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); part(y, m, mx, my, b); L.draw(y, b); y.restore(); m = q; mx = my = 0; } x.globalCompositeOperation = 'destination-out'; x.globalAlpha = l.mk.dens ?? 1; if (L?.maskAt && !l.mk.free) { mx += L.maskAt[0]; my += L.maskAt[1]; } if (L?.maskDo) { x.save(); L.maskDo(x, b); x.restore(); } else { part(x, m, mx, my, b); if (l.mk.out) rim(x, b, mx, my, m.width, m.height); } } x.restore(); return c;
  }
  /** Quanto la maschera di o (un livello) nasconde nel riquadro b, sulla tela k: con il tratto in corso e la sfumatura, senza la densita'. */
  hide(l, b, k) {
    const M = l.mk; if (M.soft > 0 && !this.liv(l) && !M.s.dirty) { /* ferma: si calcola una volta sola per tutto il foglio */ const t = M.s.tiles, key = [M.soft, M.x, M.y, M.out, this.w, this.h].join(), q = hazed.get(t); if (q?.key === key) return q.c; if (b.x1 - b.x0 === this.w && b.y1 - b.y0 === this.h) { const c = cpu(this.w, this.h); this.veil(l, b, c); hazed.set(t, { key, c }); return c; } }
    return this.veil(l, b, this.buf(k));
  }
  veil(l, b, c) {
    const M = l.mk, V = this.liv(l), r = spill(M.soft), B = r ? gridded(this.wide(b, r), M.soft, this.w, this.h) : b, y = c.x; y.save(); y.setTransform(1, 0, 0, 1, 0, 0); y.globalAlpha = 1; y.globalCompositeOperation = 'source-over'; y.beginPath(); y.rect(B.x0, B.y0, B.x1 - B.x0, B.y1 - B.y0); y.clip(); y.clearRect(B.x0, B.y0, B.x1 - B.x0, B.y1 - B.y0);
    if (V?.maskDo) V.maskDo(y, B); else { const [dx, dy] = V?.maskAt && !M.free ? V.maskAt : [0, 0]; part(y, M.s.cv, M.x + dx, M.y + dy, B); if (V?.mask || V && l.adj) { y.save(); V.draw(y, B); y.restore(); } if (M.out) rim(y, B, M.x + dx, M.y + dy, M.s.w, M.s.h); } y.restore(); if (r) soften(y, B, M.soft); return c;
  }
  /** Dove un gruppo con maschera si vede, sulla tela k: pieno = si vede. */
  groupVeil(l, b, k) { const h = this.hide(l, b, 'mask'), c = this.buf(k), y = c.x; y.save(); y.setTransform(1, 0, 0, 1, 0, 0); y.globalAlpha = 1; y.globalCompositeOperation = 'source-over'; y.beginPath(); y.rect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); y.clip(); y.clearRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); y.fillStyle = '#000'; y.fillRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); y.globalAlpha = l.mk.dens ?? 1; y.globalCompositeOperation = 'destination-out'; part(y, h, 0, 0, b); y.restore(); return c; }
  /** Il metodo di un livello o di un gruppo; mentre si scorre la lista vale quello di prova. */
  how(l, g) { const t = this.trial; return t && (g ? t.g === g : t.ids?.has(l.id)) ? t.mode : g ? this.groups[g].mode || PASS[0] : l.mode; }
  /** Compone i livelli nel riquadro b. guides: anche le guide in trasparenza; paper: sulla carta bianca. */
  paint(x, b, { paper = this.paper, guides = true, only = null, inner = 0, over = false } = {}) {
    if (b.x1 <= b.x0 || b.y1 <= b.y0) return; x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.beginPath(); x.rect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); x.clip(); if (!over) x.clearRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); if (paper) { x.fillStyle = '#fff'; x.fillRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); }
    const L = only || this.layers; for (let i = 0; i < L.length; i++) {
      const l = L[i], kids = [], G = l.gid ? under(this.groups, l.gid, inner) : 0, g = G && this.groups[G];
      if (g) {
        const run = [l], how = this.how(null, G), veil = this.layers.find(k => k.veil && k.gid === G && k.mk && (k.mk.on || this.liv(k))), pass = how === PASS[0]; while (L[i + 1]?.gid && chain(this.groups, L[i + 1].gid).includes(G)) run.push(L[++i]); if (!g.on) continue;
        const n = chain(this.groups, G).length, at = lit(g.fx) ? this.span(run, b, reach(g.fx)) : null, fx = at && g.fx, B = at || b, buf = k => this.buf(k); let S = null;
        const half = k => { x.globalAlpha = g.op; x.globalCompositeOperation = 'source-over'; part(x, dress(S, fx, B, buf, k), 0, 0, cut(b, B)); };
        if (pass && fx) { /* attraversa: il contenuto resta com'e', gli effetti gli vanno sotto e sopra */ S = this.buf('s' + n); this.paint(S.x, B, { paper: false, guides: false, only: run, inner: G }); if (veil) hold(S.x, this.groupVeil(veil, B, 'v' + n), B); if (outer(fx)) half('under'); }
        if (pass && g.op === 1 && !veil) this.paint(x, b, { paper: false, guides, only: run, inner: G, over: true });
        else {
          let c = this.buf('g' + n); const Q = pass ? b : B; x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; if (pass) { c.x.save(); c.x.setTransform(1, 0, 0, 1, 0, 0); c.x.globalAlpha = 1; c.x.globalCompositeOperation = 'copy'; c.x.beginPath(); c.x.rect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); c.x.clip(); part(c.x, x.canvas, 0, 0, b); c.x.restore(); } this.paint(c.x, Q, { paper: false, guides, only: run, inner: G, over: pass }); const m = veil && this.groupVeil(veil, Q, 'v' + n); if (m) hold(c.x, m, Q); if (!pass && fx) c = dress(c, fx, B, buf);
          if (pass) { /* attraversa: a meta' strada fra sotto e il risultato */ x.globalAlpha = g.op; x.globalCompositeOperation = 'destination-out'; if (m) part(x, m, 0, 0, b); else { x.fillStyle = '#000'; x.fillRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); } x.globalCompositeOperation = 'lighter'; } else { x.globalAlpha = g.op; x.globalCompositeOperation = how; } part(x, c, 0, 0, pass ? b : cut(b, B));
        }
        if (S && above(fx)) half('over'); continue;
      } if (l.veil) continue; while (i + 1 < L.length && L[i + 1].clip && L[i + 1].gid === l.gid && !l.adj) kids.push(L[++i]); if (!l.on || (l.guide && !guides)) continue; if (l.adj) { this.tint(x, l, b, false); continue; }
      const seen = kids.filter(k => k.on); if (!seen.length && !lit(l.fx) && !l.bif && !l.mk?.on && !this.liv(l)) { x.globalAlpha = l.op; x.globalCompositeOperation = this.how(l); const q = this.shown(l); part(x, q.cv, q.x, q.y, b); continue; }
      const F = this.near(l, b); if (!F) continue; let c = this.solo(l, F, 'a'); for (const k of seen) { if (k.adj) { this.tint(c.x, k, b, l.ink); continue; } const K = this.near(k, b); if (!K) continue; const q0 = this.solo(k, K, 'b'), q = lit(k.fx) ? dress(q0, k.fx, K, n => this.buf(n)) : q0, e = this.buf('c'); e.x.save(); e.x.beginPath(); e.x.rect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); e.x.clip(); e.x.clearRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); part(e.x, q, 0, 0, cut(b, K)); e.x.globalCompositeOperation = 'destination-in'; part(e.x, c, 0, 0, b); e.x.restore(); if (k.bif) sift(e.x, c.x, b, k.bif); c.x.save(); c.x.globalAlpha = k.op; c.x.globalCompositeOperation = this.how(k) === 'source-over' ? 'source-atop' : this.how(k); part(c.x, e, 0, 0, b); c.x.restore(); }
      if (lit(l.fx)) c = dress(c, l.fx, F, n => this.buf(n)); if (l.bif) { let z = cut(b, F); if (!this.liv(l)) { const a = this.area(l), r = reach(l.fx) + 1; z = a && cut(z, { x0: Math.floor(a.x0) - r, y0: Math.floor(a.y0) - r, x1: Math.ceil(a.x1) + r, y1: Math.ceil(a.y1) + r }); } if (z) sift(c.x, x, z, l.bif); } x.globalAlpha = l.op; x.globalCompositeOperation = this.how(l); part(x, c, 0, 0, cut(b, F));
    } x.restore();
  }
  tint(x, l, b, ink) { const w = b.x1 - b.x0, h = b.y1 - b.y0, im = x.getImageData(b.x0, b.y0, w, h), o = Uint8ClampedArray.from(im.data); P.adjust(o, l.adj.k, l.adj.p, ink); const m = l.mk && (l.mk.on || this.liv(l)) ? this.hide(l, b, 'b').x.getImageData(b.x0, b.y0, w, h).data : null, D = l.mk?.dens ?? 1, S = l.bif && sieve(o, im.data, l.bif); if (m || S || l.op < 1) for (let i = 0; i < o.length; i += 4) { const k = l.op * (m ? 1 - m[i + 3] / 255 * D : 1) * (S ? S[i >> 2] : 1); for (let c = 0; c < 4; c++) o[i + c] = im.data[i + c] + (o[i + c] - im.data[i + c]) * k; } im.data.set(o); x.putImageData(im, b.x0, b.y0); }
  /** Il pezzo da calcolare per un livello con effetti: solo attorno al suo disegno. null se non c'e' niente. */
  near(l, b) { const r = reach(l.fx); if (!r) return b; b = this.wide(b, r); if (this.liv(l)) return b; const a = this.area(l); if (!a) return null; const o = cut(b, this.wide(a, r)); return o.x1 > o.x0 && o.y1 > o.y0 ? o : null; }
  /** Come near, per un gruppo: il riquadro che contiene i livelli L e i loro effetti. null se non c'e' niente. */
  span(L, b, r) { const w = this.wide(b, r); let a = null; for (const l of L) { if (l.veil || !this.vis(l)) continue; if (l.adj || this.liv(l)) return w; const q = this.area(l); if (q) a = join(a, this.wide(q, reach(l.fx))); } if (!a) return null; const o = cut(w, this.wide(a, r)); return o.x1 > o.x0 && o.y1 > o.y0 ? o : null; }
  wide(b, r) { return r ? { x0: Math.max(0, b.x0 - r), y0: Math.max(0, b.y0 - r), x1: Math.min(this.w, b.x1 + r), y1: Math.min(this.h, b.y1 + r) } : b; }
  /** La maschera che si sta guardando da sola: solo finche' resta scelta. */
  get peeking() { const l = this.cur; return this.peek && this.onMask && l?.mk && l.id === this.peek ? l : null; }
  /** La maschera in bianco e nero: bianco si vede, nero e' nascosto. */
  bare(x, l, b) { const V = this.liv(l), k = l.mk; x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.beginPath(); x.rect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); x.clip(); x.fillStyle = '#fff'; x.fillRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); if (V?.maskDo) V.maskDo(x, b); else { const c = this.buf('mask'), y = c.x; y.save(); y.beginPath(); y.rect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); y.clip(); y.clearRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); part(y, k.s.cv, k.x, k.y, b); if (V?.mask) V.draw(y, b); y.restore(); part(x, c, 0, 0, b); if (k.out) rim(x, b, k.x, k.y, k.s.w, k.s.h); } x.restore(); }
  /** Aggiorna comp dove serve; ritorna il riquadro cambiato. */
  refresh() { let b = this.wet; this.wet = null; const saw = this.saw ||= new WeakMap(); if (b) for (const l of this.layers) if (l.flt && l.s && this.vis(l)) { const v = this.liv(l)?.replace ? this : this.shown(l).cv; if (saw.get(l) !== v) { saw.set(l, v); b = FULL(this); } } if (b) b = this.wide(b, Math.max(0, ...this.layers.map(l => reach(l.fx) + (l.mk?.on ? spill(l.mk.soft) : 0) + chain(this.groups, l.gid).reduce((n, g) => n + reach(this.groups[g].fx) + (this.groups[g].fx && this.veilOf(g)?.mk?.on ? spill(this.veilOf(g).mk.soft) : 0), 0)))); if (!b || b.x1 <= b.x0 || b.y1 <= b.y0) return null; const p = this.peeking; if (p) this.bare(this.comp.x, p, b); else this.paint(this.comp.x, b); return b; }
  /** Tutto il disegno su una tela nuova. white: sulla carta; altrimenti il bianco della carta diventa trasparente. */
  flat({ white = false, only = null } = {}) { const c = cpu(this.w, this.h), b = FULL(this); if (white) { this.paint(c.x, b, { paper: true, guides: false, only }); return c; } this.paint(c.x, b, { paper: this.paper, guides: false, only }); if (this.white) { const im = c.x.getImageData(0, 0, this.w, this.h); P.unwhite(im.data); c.x.putImageData(im, 0, 0); } return c; }
  get empty() { return !this.layers.some(l => !l.guide && !l.adj && !l.ground && l.s && l.s.box()); }

  /* ---------- foglio ---------- */
  /** Cambia foglio: ritaglia o allarga. Con cut i pixel fuori si buttano. */
  crop(x0, y0, w, h, cut) { w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h)); x0 = Math.round(x0); y0 = Math.round(y0); const old = [this.w, this.h, this.sel]; for (const l of this.layers) { l.x -= x0; l.y -= y0; if (l.m) l.m = B.mul([1, 0, 0, 1, -x0, -y0], l.m); l.flt = carryFlt(l.flt, [1, 0, 0, 1, -x0, -y0]); if (l.mk) { l.mk.x -= x0; l.mk.y -= y0; } if (cut && l.s && !l.src) { const n = new Surface(w, h); n.x.drawImage(l.s.cv, l.x, l.y); l.s = n; l.x = l.y = 0; } } this.path = this.path.map(s => B.shift(s, -x0, -y0)); this.guides = { x: this.guides.x.map(v => v - x0), y: this.guides.y.map(v => v - y0) }; this.axis = turned(this.axis, [1, 0, 0, 1, -x0, -y0]); this.shiftPicks(w, h, [1, 0, 0, 1, -x0, -y0]); this.w = w; this.h = h; this.sel = null; if (old[2]) { const o = new Uint8Array(w * h); for (let y = Math.max(0, -y0); y < Math.min(h, old[1] - y0); y++) for (let x = Math.max(0, -x0); x < Math.min(w, old[0] - x0); x++) o[y * w + x] = old[2][(y + y0) * old[0] + x + x0]; this.sel = o.some(v => v) ? o : null; } this.resized(); }
  /** Matrice su tutto il foglio (scala, rotazioni di 90 gradi, specchio). */
  turn(m, w, h) { const s = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])); this.groups = Object.fromEntries(Object.entries(this.groups).map(([k, g]) => [k, g.fx ? { ...g, fx: scaleFx(g.fx, s) } : g])); for (const l of this.layers) { l.fx = scaleFx(l.fx, s); l.flt = turnFlt(l.flt, m); if (l.src && l.m) { l.m = B.mul(m, l.m); this.render(l); } else if (l.s) this.bake(l, 's', l, m); if (l.mk) { this.sameRaw(l, () => this.bake(l.mk, 's', l.mk, m)); if (l.mk.soft) l.mk.soft *= s; } } const q = (x, y) => B.apply(m, x, y); this.path = this.path.map(p => ({ ...p, p: p.p.map(a => { const [x, y] = q(a.x, a.y); return { x, y, i: a.i && q(...a.i), o: a.o && q(...a.o) }; }) })); this.guides = { x: [], y: [] }; this.axis = turned(this.axis, m); this.shiftPicks(Math.round(w), Math.round(h), m); this.sel = null; this.px *= s; this.w = Math.round(w); this.h = Math.round(h); this.resized(); }
  bake(o, k, at, m) { const c = o[k].cv, q = this.make({ src: c, m: B.mul(m, [1, 0, 0, 1, at.x, at.y]) }); this.render(q); o[k] = q.s; at.x = q.x; at.y = q.y; }

  /* ---------- salvataggio ---------- */
  /** Selezioni messe da parte, con il loro nome. */
  get picks() { return this.kept ||= []; }
  shiftPicks(w, h, m) { this.kept = this.picks.map(p => { const c = cpu(w, h); c.x.setTransform(...m); c.x.drawImage(p.c, 0, 0); return { name: p.name, c }; }); }
  async pack() {
    const P0 = this.picks.map(p => ({ name: p.name, b: png(p.c) }));
    const L = this.layers.map(l => ({ ...l, t: l.s?.tiles, c: l.s && !l.src ? l.s.cv : null, q: l.mk && { ...l.mk, t: l.mk.s.tiles, c: l.mk.s.cv } })), out = { v: 2, w: this.w, h: this.h, px: this.px, sized: this.sized, paper: this.paper, name: this.name, act: this.act, path: this.path, guides: this.guides, ...(this.axis ? { axis: this.axis } : {}), ...(Object.keys(this.groups).length ? { groups: this.groups } : {}), layers: [] };
    const jobs = L.map(l => [l.c ? png(l.c, l.s.dirty ? null : l.t) : null, l.src && !l.text && !l.shape ? png(l.src, l.src) : null, l.q ? png(l.q.c, l.q.s.dirty ? null : l.q.t) : null, l.flt?.mask ? png(l.flt.mask.c) : null, this.rawMask(l) ? png(l.mk.raw.c) : null]); // le tele si copiano subito, prima di ogni attesa
    for (const [i, l] of L.entries()) { const [blob, src, mask, fmask, mraw] = await Promise.all(jobs[i]); out.layers.push({ name: l.name, on: l.on, op: l.op, mode: l.mode, lock: l.lock, clip: l.clip, ink: l.ink, guide: l.guide, ...(l.ground ? { ground: true } : {}), ...(l.ref ? { ref: true } : {}), ...(l.gid ? { gid: l.gid } : {}), ...(l.veil ? { veil: true } : {}), ...(l.fx ? { fx: l.fx } : {}), ...(l.flt ? { flt: { L: l.flt.L, ...(l.flt.hid ? { hid: true } : {}), ...(l.flt.lm ? { lm: l.flt.lm } : {}) } } : {}), ...(fmask ? { fmask, fm: l.flt.mask.m } : {}), ...(l.bif ? { bif: l.bif } : {}), x: l.x, y: l.y, adj: l.adj, text: l.text, shape: l.shape, m: l.m, ...(l.warp ? { warp: l.warp } : {}), ...(blob ? { blob } : {}), ...(src ? { src } : {}), ...(mask ? { mask, mx: l.q.x, my: l.q.y, mon: l.q.on, mout: l.q.out, ...(l.q.dens < 1 ? { mdens: l.q.dens } : {}), ...(l.q.soft ? { msoft: l.q.soft } : {}), ...(l.q.free ? { mfree: true } : {}), ...(mraw ? { mraw } : {}) } : {}) }); } if (P0.length) out.picks = await Promise.all(P0.map(async p => ({ name: p.name, blob: await p.b }))); return out;
  }
  /** Riapre un documento salvato, anche quelli del foglio di prima. redraw(l): ricrea l'origine di testi e forme. */
  static async open(d, redraw) {
    if (d.v !== 2) return Doc.old(d); const o = new Doc(d.w, d.h, d); o.path = d.path || []; o.guides = d.guides || { x: [], y: [] }; o.axis = tidyAxis(d.axis); for (const [k, g] of Object.entries(d.groups || {})) if (+k > 0 && g) o.groups[+k] = { name: String(g.name || 'Gruppo').slice(0, 80), on: g.on !== false, op: P.clamp(+g.op || 0, 0, 1), open: g.open !== false, ...(OKMODE.has(g.mode) ? { mode: g.mode } : {}), ...((v => v ? { fx: v } : {})(tidyFx(g.fx))), ...(d.groups[g.up] && +g.up !== +k ? { up: +g.up } : {}) };
    for (const g of Object.values(o.groups)) if (g.up && (!o.groups[g.up] || o.groups[chain(o.groups, g.up).at(-1)].up)) delete g.up; // un gruppo che gira in tondo torna libero
    for (const q of d.layers) { const l = o.make({ name: q.name, on: q.on, op: q.op, mode: OKMODE.has(q.mode) ? q.mode : 'source-over', lock: q.lock || '', clip: !!q.clip, ink: q.ink !== false, guide: !!q.guide, ground: !!q.ground, ref: !!q.ref, gid: o.groups[q.gid] ? +q.gid : 0, fx: tidyFx(q.fx), flt: tidyFlt(q.flt, OKMODE), bif: tidyBif(q.bif), x: q.x, y: q.y, adj: q.veil ? VEIL : q.adj && P.ADJ[q.adj.k] ? q.adj : null, veil: !!q.veil, text: q.text || null, shape: q.shape || null, m: q.m || null, warp: q.warp || null }); if (l.flt && q.fmask && q.fm?.length === 6) l.flt.mask = { c: await load(q.fmask), m: q.fm }; if (q.src) { l.src = await load(q.src); o.render(l); } else if ((l.text || l.shape) && redraw) { redraw(l); o.render(l); } else if (q.blob) { const c = await load(q.blob); l.s = new Surface(c.width, c.height, c); } else if (!l.adj) l.s = new Surface(o.w, o.h); if (q.mask) { const c = await load(q.mask); l.mk = { s: new Surface(c.width, c.height, c), x: q.mx || 0, y: q.my || 0, on: q.mon !== false, out: !!q.mout, dens: Number.isFinite(q.mdens) ? P.clamp(q.mdens, 0, 1) : 1, soft: P.clamp(+q.msoft || 0, 0, 2000), free: !!q.mfree }; if (q.mraw && l.warp) { l.mk.s.freeze(); l.mk.raw = { c: await load(q.mraw), of: l.mk.s.tiles }; } } o.layers.push(l); }
    for (const p of d.picks || []) try { const c = await load(p.blob); if (c.width === o.w && c.height === o.h) o.picks.push({ name: p.name, c }); } catch { /* selezione rovinata */ }
    o.act = Math.min(Number.isInteger(d.act) ? d.act : 0, o.layers.length - 1); return o;
  }
  static async old(d) { const A = 1600, o = new Doc(A, A, { px: d.px || 80, sized: !!d.sized, name: d.name || '' }); for (const l of d.layers || []) { let c = await load(l.blob); const f = l.fx; if (f && (f.mode !== 'orig' || f.thick)) { const im = c.x.getImageData(0, 0, c.width, c.height); stencil(im.data, c.width, c.height, f); c.x.putImageData(im, 0, 0); } const C = Math.cos(l.r || 0) * l.s, S = Math.sin(l.r || 0) * l.s, k = l.flip ? -1 : 1; o.add({ name: l.name || 'Livello', on: l.on !== false, op: l.op ?? 1, guide: !!l.guide, m: B.mul([C * k, S * k, -S, C, l.x, l.y], [1, 0, 0, 1, -c.width / 2, -c.height / 2]) }, c); } o.act = Math.min(d.sel ?? 0, o.layers.length - 1); return o; }
}
const hazed = new WeakMap(); // maschere sfumate gia' calcolate
const cut = (a, b) => ({ x0: Math.max(a.x0, b.x0), y0: Math.max(a.y0, b.y0), x1: Math.min(a.x1, b.x1), y1: Math.min(a.y1, b.y1) });
/** Tiene di x solo quello che la maschera m lascia vedere, nel riquadro b. */
function hold(x, m, b) { x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.beginPath(); x.rect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); x.clip(); x.globalAlpha = 1; x.globalCompositeOperation = 'destination-in'; part(x, m, 0, 0, b); x.restore(); }
/** Annerisce tutto quello che sta fuori da un riquadro. */
function rim(x, b, X, Y, w, h) { x.fillStyle = '#000'; x.beginPath(); x.rect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); x.rect(X, Y, w, h); x.fill('evenodd'); }
/** drawImage solo del pezzo che serve. */
export function part(x, c, dx, dy, b) { const x0 = Math.max(b.x0, dx), y0 = Math.max(b.y0, dy), x1 = Math.min(b.x1, dx + c.width), y1 = Math.min(b.y1, dy + c.height); if (x1 > x0 && y1 > y0) x.drawImage(c, x0 - dx, y0 - dy, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0); }
const kept = new WeakMap(); export function png(c, key = c) { if (key && kept.has(key)) return kept.get(key); const p = new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('immagine')), 'image/png')); if (key) { kept.set(key, p); p.catch(() => kept.delete(key)); } return p; }
export async function load(b) { const u = URL.createObjectURL(b), i = new Image(); i.src = u; try { await i.decode(); const c = cpu(i.naturalWidth || 1600, i.naturalHeight || 1600); c.x.drawImage(i, 0, 0, c.width, c.height); return c; } finally { URL.revokeObjectURL(u); } }
