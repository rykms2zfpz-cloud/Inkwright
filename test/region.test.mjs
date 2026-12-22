// Region maps and the import from Azgaar's Fantasy Map Generator (M16 item 22, ADR 081).
import { test } from 'vitest';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { azgaarMap } from './azgaarFixture.mjs';

const require = createRequire(import.meta.url);
const R = require('../electron/world/region.cjs');
const A = require('../electron/world/azgaar.cjs');
const P = require('../electron/world/planet.cjs');
const W = require('../electron/world/store.cjs');
const G = require('../electron/world/regions.cjs');
const { Novel } = require('../electron/core/novel.cjs');
const lib = require('../electron/builders/templates.cjs').loadAll();
const { labels, paintRegion, scaleBar } = await import('../src/regionMap.js');
const biomes = [...lib.biomes.values()], sizes = Object.fromEntries([...lib.settlements.values()].map(s => [s.id, s.population]));
const input = P.inputOf({ seed: 3, template: 'earth-like', edits: [] }, [], lib), planet = P.make('planet@1', input);
const spot = biome => { const all = [...planet.biome.keys()].filter(i => biomes[planet.biome[i]].id === biome && Math.abs(planet.points[i * 3 + 1]) < 0.8), i = all[Math.floor(all.length / 2)], d = 180 / Math.PI; return { i, at: { lat: Math.asin(planet.points[i * 3 + 1]) * d, lon: Math.atan2(planet.points[i * 3 + 2], planet.points[i * 3]) * d, km: 1200 } }; };
const region = (seed, at) => { const g = R.make('region@1', { seed, at, planet, water: input.water, biomes }); return { ...g, ...R.places(g, { seed, biomes, sizes }) }; };
const coast = region(22, spot('coast').at);
const novel = () => { const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ink-region-')); fs.writeFileSync(path.join(root, 'Chapter 01 - One.md'), '# One\n'); return new Novel(root); };

test('region@1 never changes: the same seed and spot give the same map', () => {
  const h = crypto.createHash('sha256');
  for (const a of [coast.elevation, coast.rain]) h.update(Buffer.from(Int16Array.from(a, v => Math.round(v * 5000)).buffer));
  h.update(Buffer.from(coast.biome)); h.update(JSON.stringify(coast.towns.map(t => [t.name, t.x, t.y, t.population]))); h.update(String(coast.roads.length));
  assert.equal(h.digest('hex').slice(0, 16), 'e686764d7fd23e76');
  assert.throws(() => R.make('region@9', {}), /newer version/);
});

test('a region shows the ground of the planet at its spot', () => {
  const { i, at } = spot('coast'), m = R.onMap([0, 1, 2].map(k => planet.points[i * 3 + k]), at);
  assert.ok(Math.abs(m[0] - R.W / 2) < 0.01 && Math.abs(m[1] - R.H / 2) < 0.01);
  // cells well inside the land or the sea of the planet are land or sea here too
  let right = 0, all = 0;
  for (let c = 0; c < planet.count; c++) { const q = R.onMap([0, 1, 2].map(k => planet.points[c * 3 + k]), at); if (!q || q[0] < 0 || q[1] < 0 || q[0] >= R.W || q[1] >= R.H || Math.abs(planet.elevation[c]) < 0.08) continue; all++; if ((coast.elevation[Math.floor(q[1]) * R.W + Math.floor(q[0])] >= 0) === (planet.elevation[c] >= 0)) right++; }
  assert.ok(all > 20 && right / all > 0.9, `${right} of ${all}`);
});

test('rivers run downhill to the sea, a lake, another river or the edge, and never in circles', () => {
  for (let i = 0; i < coast.flow.length; i += 7) { let at = i, n = 0; while (at >= 0 && coast.elevation[at] >= 0 && n++ < 90000) at = coast.down[at]; assert.ok(n < 90000); }
  assert.ok(coast.rivers.length > 5 && coast.rivers.every(r => r.points.length > 5 && r.width > 0));
});

test('towns stand on land, apart from each other, with their own names; roads join them on land', () => {
  const at = (x, y) => Math.floor(y) * R.W + Math.floor(x);
  assert.equal(new Set(coast.towns.map(t => t.name)).size, coast.towns.length);
  for (const t of coast.towns) { assert.ok(coast.elevation[at(t.x, t.y)] >= 0 && !coast.lake[at(t.x, t.y)]); assert.ok(t.population >= sizes[t.tier].min && t.population <= sizes[t.tier].max); assert.ok(coast.towns.every(o => o === t || Math.hypot(o.x - t.x, o.y - t.y) >= 19)); }
  assert.ok(coast.roads.length >= 10 && coast.roads.every(r => r.points.every(([x, y]) => coast.elevation[at(x, y)] >= 0)));
  const dry = region(5, spot('desert').at), poor = i => biomes[dry.biome[i]].habitability < 0.3, land = [...dry.biome.keys()].filter(i => dry.elevation[i] >= 0);
  const area = land.filter(poor).length / land.length, share = dry.towns.filter(t => poor(at(t.x, t.y))).length / dry.towns.length;
  assert.ok(area > 0.2 && share < area / 3, `${share} of the towns on the ${area} of the land that is desert`);
});

test('a region without a planet has ground too, and a dead world has no towns', () => {
  const g = R.make('region@1', { seed: 4, at: { lat: 0, lon: 0, km: 900 }, planet: null, biomes, warmth: 45, rain: 0.05 }), land = g.elevation.filter(v => v >= 0).length / g.elevation.length;
  assert.ok(land > 0.3 && land < 0.98);
  const dead = P.inputOf({ seed: 3, template: 'barren-rock', edits: [] }, [], lib), p = { ...P.make('planet@1', dead), bare: true }, m = R.make('region@1', { seed: 1, at: { lat: 10, lon: 10, km: 1200 }, planet: p, water: 0, biomes });
  assert.equal(R.places(m, { seed: 1, biomes, sizes }).towns.length, 0);
});

test('import: today’s and the older shape give the same map; unknown and missing fields are fine', () => {
  const m = A.read(azgaarMap(), biomes), at = (x, y) => Math.floor(y / 600 * m.w) * m.w + Math.floor(x / 600 * m.w);
  assert.deepEqual([m.name, m.w, m.h, m.km], ['Vellmere', 360, 240, Math.round(600 * 3 * 1.609)]);
  assert.deepEqual(m.states.map(s => [s.name, s.colour]), [['Kingdom of Vell', '#aa3355'], ['Ostran Republic', '']]);
  assert.deepEqual(m.towns.map(t => [t.key, t.name, t.tier, t.population, t.capital, t.port, t.state]), [[1, 'Vellmark', 'city', 24500, true, false, 1], [2, 'Dry Ostra', 'town', 4200, true, true, 2], [4, 'Small Hythe', 'village', 300, false, false, 1]]);
  assert.ok(m.elevation[at(300, 200)] > 0.5 && m.elevation[at(5, 5)] < 0);
  assert.deepEqual([biomes[m.biome[at(200, 200)]].id, biomes[m.biome[at(420, 200)]].id, m.state[at(200, 200)], m.state[at(420, 200)], m.state[at(5, 5)]], ['temperate-forest', 'desert', 1, 2, 0]);
  assert.deepEqual([m.rivers.length, m.rivers[0].points.length, m.roads.map(r => r.kind)], [1, 4, ['road', 'path']]);   // no sea routes; the river's step off the map is left out
  assert.deepEqual(A.read(azgaarMap('older'), biomes), m);
  const bare = azgaarMap(); delete bare.settings; delete bare.info; for (const k of ['biomes', 'burgs', 'states', 'rivers', 'routes']) delete bare.pack[k];
  assert.deepEqual([A.read(bare, biomes).towns.length, A.read(bare, biomes).name], [0, 'Imported map']);
});

test('import: what is not a map, or has no land, says so', () => {
  assert.throws(() => A.read(azgaarMap('minimal'), biomes), /"Full", not "Minimal"/);
  for (const x of [null, [], {}, { pack: 3 }, { cells: [1, 2] }, 'x']) assert.throws(() => A.read(x, biomes), { code: 'WORLD_IMPORT' });
});

test('a stored map is the same after reading it, also when the library has more biomes by then', () => {
  const m = A.read(azgaarMap(), biomes), file = JSON.parse(JSON.stringify(A.pack(m, biomes))), more = [{ id: 'new-one' }, ...biomes], back = A.unpack(file, more);
  for (let i = 0; i < m.biome.length; i += 11) { assert.equal(more[back.biome[i]].id, biomes[m.biome[i]].id); assert.equal(back.elevation[i] >= 0, m.elevation[i] >= 0); assert.ok(Math.abs(back.elevation[i] - m.elevation[i]) < 0.01); }
  assert.throws(() => A.unpack({ ...file, w: 10 }, biomes), /damaged/);
  assert.throws(() => A.unpack(null, biomes), /damaged/);
});

test('in the novel: a region, a kept town, an import with its own file, and removing both', async () => {
  const n = novel(), first = W.start(n, { cosmology: 'single-world', preset: 'classic-high-fantasy' }, lib).nodes, world = first.find(x => x.scale === 'body');
  const r = W.add(n, { parent: world.id, scale: 'region', name: 'North', at: { lat: 20, lon: 30, km: 900 } });
  assert.equal(r.generator, 'region@1');
  const v = await G.view(n, r.id, lib);
  assert.equal(v.map.km, 900);
  const loose = W.add(n, { parent: world.id, scale: 'region', name: 'Somewhere' }), v2 = await G.view(n, loose.id, lib);
  assert.ok(v2.map.towns.length > 0, 'without a spot, one where people can live is taken');
  const t = v2.map.towns[0], kept = await G.keep(n, loose.id, t.key, lib);
  assert.deepEqual([kept.node.scale, kept.node.slot, kept.node.name], ['settlement', t.key, t.name]);
  assert.equal((await G.view(n, loose.id, lib)).map.towns[0].id, kept.node.id);
  await assert.rejects(G.keep(n, loose.id, t.key, lib), /already/);

  const file = path.join(n.dir, 'export.json');
  fs.writeFileSync(file, JSON.stringify(azgaarMap()));
  const got = await G.importMap(n, world.id, file, lib), stored = path.join(n.dir, 'inkwright', 'world', 'maps', `${got.node.id}.json`);
  assert.ok(fs.existsSync(stored) && got.node.name === 'Vellmere');
  assert.deepEqual((await G.view(n, got.node.id, lib)).map.states.length, 2);
  fs.writeFileSync(file, 'no json');
  const before = W.list(n).nodes.length;
  await assert.rejects(G.importMap(n, world.id, file, lib), /not JSON/);
  assert.equal(W.list(n).nodes.length, before);
  W.remove(n, got.node.id);
  assert.equal(fs.existsSync(stored), false);
  assert.ok(fs.readdirSync(n.backupDir, { recursive: true }).some(f => String(f).endsWith(`${got.node.id}.map.json`)));
});

test('the drawing: coast and sea, names that do not overlap, a scale that is easy to read', () => {
  const out = new Uint8ClampedArray(R.W * R.H * 4);
  paintRegion(coast, biomes, 'biome', true, out, 1);
  const px = i => [...out.slice(i * 4, i * 4 + 3)], deep = coast.elevation.indexOf(Math.min(...coast.elevation)), [r, , b] = px(deep);
  assert.ok(b > r * 1.5 && out[deep * 4 + 3] === 255);
  const l = [...labels(coast.towns, R.W, R.H).entries()];
  assert.ok(l.length > coast.towns.length * 0.6);
  assert.deepEqual([scaleBar(1200), scaleBar(300), scaleBar(5000)], [200, 50, 1000]);
});
