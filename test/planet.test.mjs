// The planet generator and its map (M16 item 21, ADR 079).
import { test } from 'vitest';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { sphere } = require('../electron/world/sphere.cjs');
const P = require('../electron/world/planet.cjs');
const { planet } = require('../electron/world/planets.cjs');
const lib = require('../electron/builders/templates.cjs').loadAll();
const { nearest, direction, place, raster, colours, rivers, LAYERS } = await import('../src/planetMap.js');

const laws = ids => ids.map(id => ({ id, params: lib.laws.get(id).params }));
const input = (o = {}, ids = ['seasons', 'ley-lines']) => P.inputOf({ seed: 11, template: 'earth-like', edits: [], ...o }, laws(ids), lib);
const make = (o, ids) => P.make('planet@1', { ...input(o, ids), detail: 24 });
const share = (p, id) => P.summary(p, [...lib.biomes.values()]).biomes.find(b => b.id === id)?.share || 0;

test('the sphere: every cell once, 5 or 6 neighbours, and each neighbour knows it back', () => {
  for (const n of [1, 2, 7, 16]) {
    const s = sphere(n);
    assert.equal(s.count, 10 * n * n + 2);
    let fives = 0;
    for (let i = 0; i < s.count; i++) {
      const mine = [...s.next.slice(s.start[i], s.start[i + 1])];
      assert.ok(mine.length === 5 || mine.length === 6);
      assert.equal(new Set(mine).size, mine.length);
      if (mine.length === 5) fives++;
      for (const j of mine) assert.ok(s.next.slice(s.start[j], s.start[j + 1]).includes(i));
      assert.ok(Math.abs(Math.hypot(...s.points.slice(i * 3, i * 3 + 3)) - 1) < 1e-6);
    }
    assert.equal(fives, 12);
  }
});

test('planet@1 never changes: the same seed gives this very planet, on every machine', () => {
  const p = make();
  // Rounded, so the last bit of a sine can't matter. If this fails, saved worlds would shift: make planet@2 instead.
  const h = crypto.createHash('sha256');
  for (const k of ['elevation', 'temperature', 'rain', 'energy']) h.update(k + [...p[k]].map(x => Math.round(x * 1000) + 0).join());
  for (const k of ['plate', 'biome', 'down', 'lake']) h.update(k + p[k].join());
  assert.equal(h.digest('hex').slice(0, 16), 'b2e0da3016659098');
  assert.deepEqual(make().biome, p.biome);
  assert.notDeepEqual(make({ seed: 12 }).biome, p.biome);
});

test('the author’s settings and the type decide the planet', () => {
  for (const water of [0, 30, 100]) assert.ok(Math.abs(P.summary(make({ edits: [{ path: 'water', value: water }] }), [...lib.biomes.values()]).water - water / 100) < 0.01, `${water}%`);
  assert.ok(share(make({ template: 'desert-world' }), 'desert') > 0.1);
  assert.ok(share(make({ template: 'ice-world' }), 'ice-sheet') > 0.3);
  assert.equal(share(make({ template: 'lava-world' }), 'volcanic'), 1);
  assert.ok(make({ template: 'barren-moon' }).rain.every(x => x === 0));
  const cold = make({ edits: [{ path: 'warmth', value: -30 }] }), mean = p => p.temperature.reduce((a, b) => a + b, 0) / p.count;
  assert.ok(Math.abs(mean(make()) - mean(cold) - 30) < 0.5);
  for (const t of ['gas-giant', 'ice-giant', 'space-station', 'world-tree']) assert.equal(input({ template: t }), null, t);
  assert.deepEqual([input({ edits: [{ path: 'water', value: 'lots' }, { path: 'plates', value: 900 }] }).water > 50, input({ edits: [{ path: 'plates', value: 900 }] }).plates], [true, 60]);
  assert.throws(() => P.make('planet@9', input()), { code: 'WORLD_GENERATOR' });
});

test('magic follows the laws: none without magic, lines with them, holes with dead zones', () => {
  assert.ok(make({}, ['seasons']).energy.every(x => x === 0));
  const lines = make().energy, plain = make({}, ['mana-conservation']).energy;
  assert.ok(Math.max(...lines) > 2 && Math.max(...plain) < 1.5);
  assert.ok(make({}, ['ley-lines', 'dead-zones']).energy.some(x => x === 0));
});

test('rivers run downhill to the sea, or out of a lake; none in the sea', () => {
  const p = make();
  assert.ok(rivers(p).length > 5);
  for (let i = 0; i < p.count; i++) {
    if (p.elevation[i] < 0) { assert.equal(p.down[i], -1); continue; }
    let at = i, steps = 0;
    while (p.elevation[at] >= 0) { at = p.down[at]; assert.ok(++steps < p.count, 'no river runs in a circle'); }
  }
});

test('every climate has a landscape, and it is an ordinary one', () => {
  const biomes = [...lib.biomes.values()], fit = P.lookup(biomes);
  for (let t = 0; t < 5; t++) for (let m = 0; m < 5; m++) for (let h = 0; h < 3; h++) { const b = biomes[fit(t, m, h)]; assert.ok(!b.magical && !b.elevation.endsWith('water') && !['urban', 'void'].includes(b.id)); }
  for (const id of ['temperate-forest', 'rainforest', 'desert', 'tundra', 'grassland', 'savanna', 'mountains']) assert.ok([1, 2, 3].some(seed => share(make({ seed }), id) > 0), id);
});

test('the map: each pixel shows the nearest cell, a place comes back where it was, a disc has a middle and a rim', () => {
  const p = make();
  for (const disc of [false, true]) for (const [u, v] of [[0.5, 0.2], [0.13, 0.61], [0.8, 0.5]]) {
    const d = direction(u, v, disc), i = nearest(p, ...d);
    let best = 0;
    for (let k = 1; k < p.count; k++) { const near = j => p.points[j * 3] * d[0] + p.points[j * 3 + 1] * d[1] + p.points[j * 3 + 2] * d[2]; if (near(k) > near(best)) best = k; }
    assert.equal(i, best);
    const back = place(...d, disc);
    assert.ok(Math.abs(back[0] - u) < 1e-6 && Math.abs(back[1] - v) < 1e-6);
  }
  assert.equal(direction(0, 0, true), null);
  assert.equal(raster(p, 20, 20, true)[0], -1);
  assert.ok(raster(p, 40, 20).every(x => x >= 0 && x < p.count));
  for (const [id] of LAYERS) assert.equal(colours(p, id, [...lib.biomes.values()]).length, p.count * 3);
});

test('in the worker: the same planet, made once for the same input', async () => {
  const i = { ...input(), detail: 24 }, a = planet('planet@1', i);
  assert.equal(planet('planet@1', { ...i }), a);
  assert.deepEqual((await a).biome, make().biome);
  await assert.rejects(planet('planet@9', i), /newer version/);
});
