import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fresh, HOME, split } from '../js/dock.js';
import { BASE, tidySpaces, saved, go, store, drop, same, older, nameOf } from '../js/spaces.js';
const every = L => [...L.dock, ...L.float].flatMap(g => g.tabs).sort().join();
test('gli spazi pronti hanno tutti i pannelli una volta sola', () => { const S = tidySpaces(null); assert.equal(S.cur, 'base'); for (const [k] of BASE) assert.equal(every(saved(S, k)), HOME.flat().sort().join(), k); assert.ok(same(saved(S, 'draw'), fresh())); assert.ok(!same(saved(S, 'base'), fresh())); assert.ok(!same(saved(S, 'draw'), saved(S, 'sten'))); });
test('uno spazio ricorda i ritocchi passando a un altro e torna com\'era salvato', () => {
  const S = tidySpaces({}), L = fresh(), w = split(L, L.dock[2], 'hist'); Object.assign(w, { x: 50, y: 60, w: 300, h: 280 }); const id = store(S, '  Il  mio ', L); assert.equal(nameOf(S, id), 'Il mio'); assert.equal(S.cur, id); assert.ok(same(saved(S), L));
  L.w = 400; let N = go(S, 'draw', L); assert.equal(S.cur, 'draw'); assert.ok(same(N, saved(S, 'draw'))); N = go(S, id, N); assert.equal(N.w, 400); assert.equal(saved(S).w, 312); const again = tidySpaces(JSON.parse(JSON.stringify(S))); assert.deepEqual(again, S);
  N.w = 333; assert.equal(store(S, 'IL MIO', N), id); assert.equal(S.list.length, 1); assert.equal(saved(S).w, 333); assert.equal(S.live[id], undefined);
});
test('nomi vuoti o degli spazi pronti non si usano; togliere quello in uso torna agli Essenziali', () => { const S = tidySpaces({}); assert.equal(store(S, '  ', fresh()), null); assert.equal(store(S, 'stencil', fresh()), null); const a = store(S, 'A', fresh()), b = store(S, 'B', fresh()); assert.notEqual(a, b); drop(S, b); assert.equal(S.cur, 'base'); assert.deepEqual(S.list.map(q => q.name), ['A']); });
test('dati rovinati non bloccano l\'editor', () => { const S = tidySpaces({ cur: 's9', list: [null, { id: 'x' }, { id: 's1', name: 'Ok', L: { dock: 'no' } }, { id: 's1', name: 'Doppio', L: {} }], live: { s7: {}, base: { w: 1e9 } } }); assert.equal(S.cur, 'base'); assert.equal(S.list.length, 1); assert.equal(every(S.list[0].L), HOME.flat().sort().join()); assert.deepEqual(Object.keys(S.live), ['base']); assert.equal(S.live.base.w, 560); });
test('all\'inizio a lato ci sono solo i livelli; chi aveva una partenza di prima la riconosce', () => { const L = saved(tidySpaces(null)); assert.deepEqual(L.dock.filter(g => !g.off).map(g => g.at), ['lay']); assert.ok(older(fresh())); assert.ok(!older(L)); const M = fresh(); M.w = 400; assert.ok(!older(M)); });
test('«Come Photoshop»: colore e livelli aperti, proprieta\' chiuse ma a portata', () => { const L = saved(tidySpaces(null), 'ps'); assert.deepEqual(L.dock.map(g => [g.at, !!g.min, !!g.off]), [['color', false, false], ['prop', true, false], ['lay', false, false]]); });
