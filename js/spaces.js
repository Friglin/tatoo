// Spazi di lavoro: disposizioni dei pannelli con un nome. Ognuno ricorda anche i ritocchi fatti mentre lo si usa; "Reimposta" torna a com'era salvato.
import { fresh, tidy } from './dock.js';
export const BASE = [['base', 'Essenziali'], ['ps', 'Come Photoshop'], ['draw', 'Tutto aperto'], ['sten', 'Stencil']];
const MADE = {
  draw: fresh, // tutti i gruppi aperti, com'era all'inizio
  base: () => tidy({ w: 312, dock: [{ tabs: ['color', 'sw'], at: 'color', off: true }, { tabs: ['lay', 'path', 'hist'], at: 'lay' }, { tabs: ['prop', 'adj', 'sten'], at: 'prop', off: true }] }), // a lato solo i livelli: il colore si apre dal suo pallino
  ps: () => tidy({ w: 312, dock: [{ tabs: ['color', 'sw'], at: 'color' }, { tabs: ['prop', 'adj', 'sten'], at: 'prop', min: true }, { tabs: ['lay', 'path', 'hist'], at: 'lay' }] }), // colore in alto e livelli sotto; le proprieta' si aprono con un clic
  sten: () => tidy({ w: 312, dock: [{ tabs: ['sten', 'prop', 'adj'], at: 'sten' }, { tabs: ['lay', 'path', 'hist'], at: 'lay' }, { tabs: ['color', 'sw'], at: 'color', off: true }] })
};
/** Le partenze di prima: chi non le ha mai toccate passa a quella nuova. */
export const older = L => same(L, fresh()) || same(L, tidy({ w: 312, dock: [{ tabs: ['color', 'sw'], at: 'color' }, { tabs: ['lay', 'path', 'hist'], at: 'lay' }, { tabs: ['prop', 'adj', 'sten'], at: 'prop', min: true }] }));
/** Due disposizioni uguali a vedersi; la scheda aperta non conta. */
export const same = (a, b) => { const g = q => [q.tabs, Math.round(q.r || 0), !!q.min, !!q.off], f = L => JSON.stringify([Math.round(L.w), L.dock.map(g), L.float.map(q => [...g(q), Math.round(q.x), Math.round(q.y), Math.round(q.w), Math.round(q.h || 0)])]); return f(a) === f(b); };
const copy = L => tidy(JSON.parse(JSON.stringify(L))), name = v => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
/** Spazi letti dal browser: { cur, list: [{ id, name, L }], live: { id: disposizione ritoccata } }. */
export function tidySpaces(s) {
  const list = (Array.isArray(s?.list) ? s.list : []).filter(q => q && /^s\d+$/.test(q.id) && name(q.name) && q.L).slice(0, 40).map(q => ({ id: q.id, name: name(q.name), L: tidy(q.L) })).filter((q, i, A) => A.findIndex(z => z.id === q.id) === i), ok = id => id in MADE || list.some(q => q.id === id), live = Object.fromEntries(Object.entries(s?.live && typeof s.live === 'object' ? s.live : {}).filter(([k, L]) => ok(k) && L).map(([k, L]) => [k, tidy(L)]));
  return { cur: ok(s?.cur) ? s.cur : 'base', list, live };
}
export const nameOf = (S, id) => BASE.find(q => q[0] === id)?.[1] || S.list.find(q => q.id === id)?.name || '';
/** La disposizione salvata di uno spazio, sempre una copia nuova. */
export const saved = (S, id = S.cur) => MADE[id] ? MADE[id]() : copy(S.list.find(q => q.id === id).L);
/** Passa a un altro spazio. L: com'e' adesso. Ritorna la disposizione da mostrare. */
export function go(S, id, L) { S.live[S.cur] = copy(L); S.cur = id; return S.live[id] ? copy(S.live[id]) : saved(S, id); }
/** Salva L con un nome; se c'e' gia' uno spazio dell'utente con quel nome lo aggiorna. Ritorna il suo id, o null se il nome non va. */
export function store(S, n, L) { n = name(n); if (!n || BASE.some(q => q[1].toLowerCase() === n.toLowerCase())) return null; let q = S.list.find(q => q.name.toLowerCase() === n.toLowerCase()); if (!q) S.list.push(q = { id: 's' + (1 + Math.max(0, ...S.list.map(q => +q.id.slice(1)))), name: n }); q.L = copy(L); delete S.live[q.id]; if (S.cur !== q.id) { delete S.live[S.cur]; S.cur = q.id; } return q.id; }
/** Toglie uno spazio dell'utente. Se era quello in uso si resta con i pannelli come sono, negli Essenziali. */
export function drop(S, id) { S.list = S.list.filter(q => q.id !== id); delete S.live[id]; if (S.cur === id) S.cur = 'base'; }
