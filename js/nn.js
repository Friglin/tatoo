// Un motore piccolo per reti piccole (i volti): gira ovunque e subito, senza scaricare quello grande. Le reti le prepara tools/build_face.py. Senza interfaccia.
/** Dal formato di build_face.py alla rete pronta. j: { ops, out }, u: pesi (Uint8Array). */
export function unpack(j, u) {
  const b = u.slice().buffer, F = (at, n) => new Float32Array(b, at, n);
  return { out: j.out, ops: j.ops.map(o => { if (o[0] === 'prelu') return { t: o[0], i: o[1], at: o[2], a: null, b }; if (o[0] === 'pad') return { t: o[0], i: o[1], n: o[2] }; if (o[0] !== 'conv') return { t: o[0], i: o[1] }; const [i, c, k, s, g, pt, pl] = o[2], n = c * i / g * k * k, S = F(o[3], c), Q = new (j.bits === 16 ? Int16Array : Int8Array)(b, o[5], n), per = n / c; return { t: 'conv', i: o[1], ci: i, c, k, s, g, pt, pl, pb: o[2][7], pr: o[2][8], b: F(o[4], c), w: Float32Array.from(Q, (v, e) => v * S[(e / per) | 0]) }; }) };
}
/** Il file unico: lunghezza della descrizione, descrizione, pesi. */
export function open(buf) { const n = new DataView(buf).getUint32(0, true); return unpack(JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), new Uint8Array(buf, 4 + n)); }
function conv(t, L) {
  const { w, h, d } = t, { s, k, g, c: C, w: V } = L, W = Math.floor((w + L.pl + L.pr - k) / s) + 1, H = Math.floor((h + L.pt + L.pb - k) / s) + 1, m = W * H, n = w * h, out = new Float32Array(C * m), a = L.ci / g, per = C / g;
  for (let c = 0; c < C; c++) {
    const o = out.subarray(c * m, c * m + m), z = L.b[c], from = Math.floor(c / per) * a;
    if (k === 1 && s === 1) { let e = 0; if (z) o.fill(z); for (; e + 3 < a; e += 4) { const p = V[c * a + e], q = V[c * a + e + 1], r = V[c * a + e + 2], u = V[c * a + e + 3], A = (from + e) * n, B = A + n, D = B + n, E = D + n; for (let i = 0; i < m; i++) o[i] += p * d[A + i] + q * d[B + i] + r * d[D + i] + u * d[E + i]; } for (; e < a; e++) { const p = V[c * a + e], A = (from + e) * n; for (let i = 0; i < m; i++) o[i] += p * d[A + i]; } continue; }
    if (z) o.fill(z);
    for (let e = 0; e < a; e++) { const S = (from + e) * n; for (let j = 0; j < k * k; j++) { const v = V[(c * a + e) * k * k + j]; if (!v) continue; const dx = j % k - L.pl, dy = ((j / k) | 0) - L.pt, x0 = Math.max(0, Math.ceil(-dx / s)), x1 = Math.min(W - 1, Math.floor((w - 1 - dx) / s)); for (let y = 0; y < H; y++) { const Y = y * s + dy; if (Y < 0 || Y >= h) continue; const r = S + Y * w + dx, q = y * W; if (s === 1) for (let x = x0; x <= x1; x++) o[q + x] += v * d[r + x]; else for (let x = x0; x <= x1; x++) o[q + x] += v * d[r + x * s]; } } }
  } return { d: out, c: C, w: W, h: H };
}
const OPS = {
  conv, relu: t => ({ ...t, d: t.d.map(v => v < 0 ? 0 : v) }),
  prelu(t, L) { const a = new Float32Array(L.b, L.at, t.c), n = t.w * t.h, d = new Float32Array(t.d.length); for (let c = 0; c < t.c; c++) { const k = a[c]; for (let i = c * n; i < c * n + n; i++) { const v = t.d[i]; d[i] = v < 0 ? v * k : v; } } return { ...t, d }; },
  max(t) { const W = t.w >> 1, H = t.h >> 1, d = new Float32Array(t.c * W * H); for (let c = 0; c < t.c; c++) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (c * t.h + 2 * y) * t.w + 2 * x; d[(c * H + y) * W + x] = Math.max(t.d[i], t.d[i + 1], t.d[i + t.w], t.d[i + t.w + 1]); } return { d, c: t.c, w: W, h: H }; },
  up(t) { const W = t.w * 2, H = t.h * 2, d = new Float32Array(t.c * W * H); for (let c = 0; c < t.c; c++) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) d[(c * H + y) * W + x] = t.d[(c * t.h + (y >> 1)) * t.w + (x >> 1)]; return { d, c: t.c, w: W, h: H }; },
  add(t, L, s) { const d = new Float32Array(t.d.length); for (let i = 0; i < d.length; i++) d[i] = t.d[i] + s.d[i]; return { ...t, d }; },
  pad(t, L) { const d = new Float32Array((t.c + L.n) * t.w * t.h); d.set(t.d); return { ...t, c: t.c + L.n, d }; },
};
/** Fa girare la rete. d: numeri canale per canale. Ritorna le uscite { d, c, w, h }. */
export function run(N, d, c, w, h) {
  const last = new Map(); N.ops.forEach((o, k) => o.i.forEach(i => last.set(i, k + 1))); const V = [{ d, c, w, h }]; N.ops.forEach((o, k) => { V[k + 1] = OPS[o.t](V[o.i[0]], o, V[o.i[1]]); for (const i of o.i) if (last.get(i) === k + 1 && !N.out.includes(i)) V[i] = null; }); return N.out.map(i => V[i]);
}
