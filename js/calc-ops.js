// Le operazioni pesanti sulla foto, senza interfaccia: le stesse nel worker e, se manca, nella pagina.
import * as G from './geometry.js';
import * as A from './scan.js';
import * as B from './body.js';
import * as I from './ink.js';
import * as N from './moles.js';
import { plan } from './plan.js';
import * as F from './face.js';

const CELLS = ['gm', 'parts', 'thick', 'r', 'pad', 'base', 'net3d'], copy = d => d.slice();
const cellsOf = (mask, net, D, w, h, gw, gh) => { const p = A.cells({ mask, net, D, w, h }, gw, gh); return Object.fromEntries(CELLS.map(k => [k, p[k]])); };
/** Zone lette insieme alle celle, se servono: q = { fam, face }. */
const kindsFor = (q, net, gm, gw, gh) => q && net ? { fam: q.fam, face: q.face, out: B.kindsOf(net, gm, gw, gh, q.fam, q.face) } : null;
const colorSkin = (lab, w, h) => G.segment(lab, w, h, ...G.autoSeed(lab, w, h));
const ops = {
  /** Da un disegno allo stencil: i segni da trasferire. q: pixel per millimetro. La rete dei punti del volto si scarica solo se un volto c'e'. */
  async plan({ px, w, h, q }) { const L = F.spots(px, w, h); if (L.length) await F.ready(); return plan(px, w, h, q, { faces: () => F.faces(px, w, h, L) }); },
  /** Foto appena aperta: colori, pelle (dal colore se non c'e' gia') e celle. */
  photo({ px, w, h, gw, gh, mask, net, D, zones }) { const lab = G.toLab(px, w * h), even = G.evenChroma(lab, w, h), m = mask || colorSkin(lab, w, h), cells = cellsOf(m, net, D, w, h, gw, gh); return { lab, even, mask: m, soft: G.blur(m, w, h, 1, 2), cells, kinds: kindsFor(zones, net, cells.gm, gw, gh) }; },
  skin({ lab, w, h }) { return colorSkin(lab, w, h); },
  /** Uscite della rete -> pelle, rilievo e celle. keep: pelle da non cambiare. */
  scan({ lab, even, w, h, gw, gh, o, keep, zones }) { const found = keep || A.skinOf({ lab, even, w, h }, o), net = B.pack(B.solidInk(o, lab, w, h)), D = G.bilinear(o.dep.d, o.dep.w, o.dep.h, gw, gh), mask = found || colorSkin(lab, w, h), cells = cellsOf(mask, net, D, w, h, gw, gh); const all = { ...net, edge: B.creases(lab, w, h, cells.gm, gw, gh), geo: { ...net.geo, d: copy(net.geo.d) }, tok: { ...net.tok, d: copy(net.tok.d) } }; return { found: !!found, mask, net: all, kinds: kindsFor(zones, all, cells.gm, gw, gh), D, soft: G.blur(mask, w, h, 1, 2), cells }; },
  /** Pelle corretta a mano o rilievo riletto: celle e zone nuove. */
  cells({ mask, net, D, w, h, gw, gh, zones }) { const cells = cellsOf(mask, net, D, w, h, gw, gh); return { soft: G.blur(mask, w, h, 1, 2), cells, kinds: kindsFor(zones, net, cells.gm, gw, gh) }; },
  /** Il neo dentro una zona segnata a mano. */
  mole(a) { return N.define(a); },
  /** Possibili nei. perCm: celle per centimetro. */
  moles({ px, w, h, gw, gh, gm, kind, ink, perCm }) { return N.find({ px, w, h, gw, gh, perCm: perCm * w / gw, cells: N.where({ gm, kind, gw, gh, perCm, head: G.KINDS.indexOf('testa'), ink: ink ? G.bilinear(Float32Array.from(ink.d, v => v / 255), ink.w, ink.h, gw, gh) : null }) }); },
  /** Tatuaggi gia' presenti. */
  ink({ px, mask, w, h, gw, gh, net, vol, gm, perCm, kind, paint }) {
    const n = w * h, up = (d, a, b) => G.bilinear(d, a, b, w, h), geo = net && net.geo, prob = net && net.ink ? up(Float32Array.from(net.ink.d, v => v / 255), net.ink.w, net.ink.h) : I.guessInk(px, mask, w, h); let rel = null;
    if (net) { const t = net.tok, m = G.bilinear(t.d.subarray(0, t.w * t.h), t.w, t.h, gw, gh), v = [...m].filter((_, i) => gm[i]).sort((a, b) => a - b), c = v[v.length >> 1] || 0; rel = m.map(q => Math.exp(q - c)); }
    return I.readTattoos({ px, mask, prob, w, h, nrm: geo ? [0, 1, 2].map(c => up(geo.d.subarray(c * geo.w * geo.h, (c + 1) * geo.w * geo.h), geo.w, geo.h)) : null, paint }, { gw, gh, vol, gm, perCm, rel, kind });
  },
};
export const run = (op, a) => ops[op](a);
