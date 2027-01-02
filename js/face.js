// Dove sono i volti in un disegno o in una foto, e dove hanno palpebre, iridi, naso e labbra. Due reti: YuNet trova il volto, Face Mesh ne segna 478 punti. Senza interfaccia.
import { unpack, open, run } from './nn.js';
import { NET, W as PACK } from './face-net.js';
let yu = null, mesh = null, job = null;
/** Scarica la rete dei punti, una volta sola. Senza rete, o se manca il file, torna false e lo stencil si fa come se non ci fossero volti. */
export const ready = () => job || (job = fetch(new URL('../vendor/face-model.wasm', import.meta.url)).then(r => { if (!r.ok) throw new Error('volti ' + r.status); return r.arrayBuffer(); }).then(b => { give(b); return true; }).catch(e => { job = null; console.warn('Volti', e.message); return false; }));
/** La rete dei punti gia' in mano (prove, oppure letta altrove). */
export const give = b => { mesh = open(b); };
export const loaded = () => !!mesh;
const sig = v => 1 / (1 + Math.exp(-v));
/** Ritaglio quadrato ruotato, media dei pixel sul bianco: lato z pixel, centro (x, y), lato s e angolo a nel disegno. Numeri da 0 a 1 canale per canale. */
function crop(px, w, h, z, x, y, s, a) {
  const o = new Float32Array(3 * z * z), c = Math.cos(a) * s / z, d = Math.sin(a) * s / z, m = Math.max(1, Math.min(4, Math.round(s / z))), n = z * z;
  for (let v = 0; v < z; v++) for (let u = 0; u < z; u++) { let R = 0, G = 0, B = 0; for (let k = 0; k < m * m; k++) { const U = u - z / 2 + (k % m + .5) / m, V = v - z / 2 + (((k / m) | 0) + .5) / m, X = x + U * c - V * d - .5, Y = y + U * d + V * c - .5, X0 = Math.floor(X), Y0 = Math.floor(Y), fx = X - X0, fy = Y - Y0; for (let j = 0; j < 4; j++) { const p = X0 + (j & 1), q = Y0 + (j >> 1), t = (j & 1 ? fx : 1 - fx) * (j >> 1 ? fy : 1 - fy); if (p < 0 || q < 0 || p >= w || q >= h) { R += t; G += t; B += t; continue; } const i = (q * w + p) * 4, A = px[i + 3] / 255; R += t * (1 - A + A * px[i] / 255); G += t * (1 - A + A * px[i + 1] / 255); B += t * (1 - A + A * px[i + 2] / 255); } } const i = v * z + u, k = m * m; o[i] = R / k; o[n + i] = G / k; o[2 * n + i] = B / k; } return o;
}
/** I volti visti da lontano, senza i punti: bastano a sapere se la rete grande serve. Prima tutto il disegno; se non c'e' niente, un volto che riempie il foglio. */
export const spots = (px, w, h, min = .55) => { const F = spot(px, w, h, 480, min); return F.length ? F : spot(px, w, h, 192, min); };
/** YuNet sul quadrato che contiene il disegno, ridotto a z pixel. Ritorna volti { s, x, y, w, h, p: occhio, occhio, naso, bocca, bocca } in pixel del disegno. */
function spot(px, w, h, z, min) {
  yu ||= unpack(NET, Uint8Array.from(atob(PACK), c => c.charCodeAt(0))); const S = Math.max(w, h), k = S / z, d = crop(px, w, h, z, S / 2, S / 2, S, 0), n = z * z, b = new Float32Array(3 * n); for (let i = 0; i < n; i++) { b[i] = d[2 * n + i] * 255; b[n + i] = d[n + i] * 255; b[2 * n + i] = d[i] * 255; }
  const O = run(yu, b, 3, z, z), F = []; for (let l = 0; l < 3; l++) { const g = 8 << l, [c, o, q, t] = [O[l], O[3 + l], O[6 + l], O[9 + l]], m = c.w * c.h; for (let i = 0; i < m; i++) { const s = Math.sqrt(sig(c.d[i]) * sig(o.d[i])); if (s < min) continue; const X = i % c.w, Y = (i / c.w) | 0, W = Math.exp(q.d[2 * m + i]) * g, H = Math.exp(q.d[3 * m + i]) * g; F.push({ s, x: ((X + q.d[i]) * g - W / 2) * k, y: ((Y + q.d[m + i]) * g - H / 2) * k, w: W * k, h: H * k, p: [0, 1, 2, 3, 4].map(j => [(X + t.d[2 * j * m + i]) * g * k, (Y + t.d[(2 * j + 1) * m + i]) * g * k]) }); } }
  const over = (a, b) => { const W = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), H = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); return W > 0 && H > 0 ? W * H / Math.min(a.w * a.h, b.w * b.h) : 0; }, K = []; for (const f of F.sort((a, b) => b.s - a.s)) if (K.every(g => over(f, g) < .4)) K.push(f); return K;
}
/** I volti di un disegno: [{ s, p: 478 punti [x, y] in pixel, io: distanza fra le pupille, sure }]. Serve la rete dei punti; senza, lista vuota. */
export function faces(px, w, h, F = mesh && spots(px, w, h), most = 6) {
  if (!mesh) return []; const out = [];
  for (const f of F.slice(0, most)) {
    let [a, b] = f.p, r = Math.atan2(b[1] - a[1], b[0] - a[0]), x = f.x + f.w / 2, y = f.y + f.h / 2, s = 1.25 * Math.max(f.w, f.h), P = null, sure = 0;
    for (let t = 0; t < 2; t++) { const [o, e] = run(mesh, crop(px, w, h, 256, x, y, s, r), 3, 256, 256), c = Math.cos(r) * s / 256, d = Math.sin(r) * s / 256; sure = sig(e.d[0]); if (sure < .5) break; P = Array.from({ length: 478 }, (_, i) => { const U = o.d[i * 3] - 128, V = o.d[i * 3 + 1] - 128; return [x + U * c - V * d, y + U * d + V * c]; }); if (t) break; r = Math.atan2(P[263][1] - P[33][1], P[263][0] - P[33][0]); const C = Math.cos(-r), D = Math.sin(-r); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const [X, Y] of P) { const U = X * C - Y * D, V = X * D + Y * C; x0 = Math.min(x0, U); x1 = Math.max(x1, U); y0 = Math.min(y0, V); y1 = Math.max(y1, V); } const U = (x0 + x1) / 2, V = (y0 + y1) / 2; x = U * C + V * D; y = -U * D + V * C; s = 1.3 * Math.max(x1 - x0, y1 - y0); }
    if (P && sure >= .5) out.push({ s: f.s, sure, p: P, io: Math.hypot(P[473][0] - P[468][0], P[473][1] - P[468][1]) });
  } return out;
}
