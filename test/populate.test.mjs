// Peoples, towns, states and realms (M16 item 23, ADR 082).
import { test } from 'vitest';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Q = require('../electron/world/populate.cjs');
const P = require('../electron/world/planet.cjs');
const S = require('../electron/world/space.cjs');
const W = require('../electron/world/store.cjs');
const N = require('../electron/world/peoples.cjs');
const G = require('../electron/world/regions.cjs');
const { Novel } = require('../electron/core/novel.cjs');
const lib = require('../electron/builders/templates.cjs').loadAll();
const { tinted, colours } = await import('../src/planetMap.js');
const biomes = [...lib.biomes.values()], race = id => { const r = lib.races.get(id); return { ...r, distrusted: [...r.traits, ...r.handicaps].includes('distrusted') }; };
const earth = seed => P.make('planet@1', P.inputOf({ seed, template: 'earth-like', edits: [] }, [], lib)), planet = earth(3);
const live = (ids, more = {}, p = planet) => Q.populate(p, { seed: 3, races: ids.map(race), biomes, organizations: ['holy-church', 'thieves-guild'], ...more });
const four = live(['human', 'high-elf', 'dwarf', 'orc']);
const novel = () => { const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ink-people-')); fs.writeFileSync(path.join(root, 'Chapter 01 - One.md'), '# One\n'); return new Novel(root); };
const print = v => crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 16);

test('populate@1 and realms@1 never change', () => {
  const g = S.make('galaxy@1', { seed: 5, type: 'spiral-galaxy' });
  assert.deepEqual([print([[...four.state], four.towns.map(t => [t.name, t.cell, t.population]), four.states, four.relations]), print(Q.realms({ seed: 5, races: ['human', 'orc'].map(race), galaxy: g }).realms.map(r => r.name))], ['76c549957855fdbd', '2fca025041b52ae2']);
});

test('each people lives mostly on land it likes, and nobody on ice or in the sea', () => {
  for (let r = 1; r <= 4; r++) assert.ok(four.culture.filter(c => c === r).length > 50, four.races[r - 1]);
  for (let i = 0; i < planet.count; i++) if (four.culture[i]) assert.ok(planet.elevation[i] >= 0 && biomes[planet.biome[i]].id !== 'ice-sheet');
  const share = (r, ids) => { let on = 0, all = 0; for (let i = 0; i < planet.count; i++) if (four.culture[i] === r) { all++; if (ids.includes(biomes[planet.biome[i]].id)) on++; } return on / all; };
  const land = ids => { let on = 0, all = 0; for (let i = 0; i < planet.count; i++) if (four.culture[i]) { all++; if (ids.includes(biomes[planet.biome[i]].id)) on++; } return on / all; };
  const wood = ['temperate-forest', 'ancient-forest'], high = ['mountains', 'hills'];
  assert.ok(share(2, wood) > land(wood) || share(3, high) > land(high));
});

test('states: as many as asked for, each with a capital of its own on its own land, one piece of rule per cell', () => {
  for (const n of [1, 6, 25]) assert.equal(live(['human', 'orc'], { states: n }).states.length, n);
  four.states.forEach((s, k) => { const c = four.towns[s.capital]; assert.ok(c.capital && c.state === k + 1 && four.state[c.cell] === k + 1); assert.ok(s.cells > 0 && s.population > 0 && lib.polities.has(s.type)); });
  assert.equal(new Set(four.towns.map(t => t.name)).size, four.towns.length);
  assert.deepEqual([...new Set(four.states.map(s => s.race))].sort(), [1, 2, 3, 4]);
  for (const t of four.towns) assert.ok(four.culture[t.cell] === t.race && t.population >= 700 && t.population <= 1.2e6);
});

test('relations are between neighbours only, known to the library, and wary peoples quarrel more', () => {
  for (const r of four.relations) { assert.ok(r.a < r.b && lib.relations.has(r.type)); let touch = false; for (let i = 0; i < planet.count && !touch; i++) if (four.state[i] === r.a + 1) for (let k = planet.start[i]; k < planet.start[i + 1]; k++) if (four.state[planet.next[k]] === r.b + 1) touch = true; assert.ok(touch); }
  const quarrels = ids => { let bad = 0, all = 0; for (const seed of [1, 2, 3, 4]) for (const r of live(ids, { seed, states: 20 }).relations) { all++; if (['at-war', 'cold-war', 'rival'].includes(r.type)) bad++; } return bad / all; };
  assert.ok(quarrels(['orc', 'goblin']) > quarrels(['human']));
});

test('peoples of the sea live and rule in the sea; a people that finds nothing is no error', () => {
  const m = live(['merfolk', 'human']);
  let wet = 0;
  for (let i = 0; i < planet.count; i++) { if (m.culture[i] === 1) { wet++; assert.ok(planet.elevation[i] < 0); } if (m.state[i]) assert.equal(planet.elevation[i] < 0, m.states[m.state[i] - 1].race === 1); }
  assert.ok(wet > 50);
  const ice = P.make('planet@1', { ...P.inputOf({ seed: 3, template: 'ocean-world', edits: [{ path: 'water', value: 100 }] }, [], lib) });
  const none = live(['dwarf'], {}, ice);
  assert.deepEqual([none.states.length, none.towns.length], [0, 0]);
});

test('realms: stars have an owner or none, worlds in a system belong to a realm', () => {
  const g = S.make('galaxy@1', { seed: 9, type: 'spiral-galaxy' }), r = Q.realms({ seed: 9, races: ['human', 'high-elf'].map(race), galaxy: g });
  assert.ok(r.realms.length >= 4 && r.realm.length === g.count && Math.max(...r.realm) === r.realms.length && r.realm.includes(0));
  const s = S.make('system@1', { seed: 9, star: lib.celestial.get('yellow-dwarf') }), habitable = [...lib.celestial.values()].filter(c => c.habitable).map(c => c.id);
  for (let seed = 1; seed < 20; seed++) { const y = Q.realms({ seed, races: [race('human')], orbits: s.orbits, habitable }); for (const w of y.worlds) assert.ok(y.realms[w.realm] && s.orbits[w.slot] && w.population > 0); }
});

test('in the novel: nobody until the author picks; names, forms and relations are kept; the region map shows the same states', async () => {
  const n = novel(), world = W.start(n, { cosmology: 'single-world', preset: 'classic-high-fantasy', seed: 7 }, lib).nodes.find(x => x.scale === 'body');
  const empty = await N.view(n, world.id, lib, ['dwarf']);
  assert.deepEqual([empty.people, empty.chosen, empty.suggested[0]], [null, [], 'dwarf']);
  const set = edits => W.save(n, { ...W.get(n, world.id), edits }, lib);
  set([{ path: 'races', value: ['human', 'orc', 'no-such-race'] }]);
  const v = await N.view(n, world.id, lib);
  assert.deepEqual(v.chosen.map(c => c.id), ['human', 'orc']);
  const k = v.people.relations[0];
  set([{ path: 'races', value: ['human', 'orc'] }, { path: 'state.0.name', value: 'Velmora' }, { path: 'state.0.type', value: 'theocracy' }, { path: `relation.${k.a}.${k.b}`, value: 'at-war' }, { path: 'state.1.type', value: 'no-such-form' }]);
  const v2 = await N.view(n, world.id, lib);
  assert.deepEqual([v2.people.states[0].name, v2.people.states[0].type, v2.people.relations[0].type, v2.people.states[1].type], ['Velmora', 'theocracy', 'at-war', v.people.states[1].type]);

  const input = P.inputOf(W.get(n, world.id), W.lawsAt(W.list(n).nodes, world.id, lib).laws, lib), p = P.make('planet@1', input), c = v.people.towns[0].cell, d = 180 / Math.PI;
  const region = W.add(n, { parent: world.id, scale: 'region', name: 'Heartland', at: { lat: Math.asin(p.points[c * 3 + 1]) * d, lon: Math.atan2(p.points[c * 3 + 2], p.points[c * 3]) * d, km: 1200 } });
  const { map } = await G.view(n, region.id, lib), seat = map.towns.find(t => t.key === 1000);
  assert.ok(seat && seat.capital && seat.name === v.people.towns[0].name && Math.hypot(seat.x - 180, seat.y - 120) < 18);
  assert.equal(map.states[seat.state - 1].name, 'Velmora');
  assert.ok(map.state.some(Boolean) && map.towns.length > map.towns.filter(t => t.key >= 1000).length, 'and villages of its own');
  const kept = await G.keep(n, region.id, 1000, lib);
  assert.match(kept.node.notes, /capital of Velmora/);
});

test('a capital the fine coast puts under water moves to the nearest land instead of vanishing', async () => {
  const n = novel(), world = W.start(n, { cosmology: 'single-world', preset: 'classic-high-fantasy', seed: 376 }, lib).nodes.find(x => x.scale === 'body');
  W.save(n, { ...W.get(n, world.id), edits: [{ path: 'races', value: ['human', 'orc'] }] }, lib);
  const v = await N.view(n, world.id, lib), input = P.inputOf(W.get(n, world.id), W.lawsAt(W.list(n).nodes, world.id, lib).laws, lib), p = P.make('planet@1', input), c = v.people.towns[0].cell, d = 180 / Math.PI;
  const region = W.add(n, { parent: world.id, scale: 'region', name: 'Heartland', at: { lat: Math.asin(p.points[c * 3 + 1]) * d, lon: Math.atan2(p.points[c * 3 + 2], p.points[c * 3]) * d, km: 1200 } });
  const { map } = await G.view(n, region.id, lib), seat = map.towns.find(t => t.key === 1000);
  assert.equal(seat?.name, v.people.towns[0].name);
  assert.ok(map.elevation[Math.floor(seat.y) * map.w + Math.floor(seat.x)] >= 0 && Math.hypot(seat.x - 180, seat.y - 120) < 20);
});

test('no peoples on a dead world, and the reason is said', async () => {
  const n = novel(), sys = W.start(n, { cosmology: 'single-world', preset: 'classic-high-fantasy' }, lib).nodes.find(x => x.scale === 'system'), rock = W.add(n, { parent: sys.id, scale: 'body', name: 'Rock', template: 'barren-rock' });
  assert.match((await N.view(n, rock.id, lib)).why, /air and food/);
  assert.deepEqual([(await N.view(n, sys.id, lib)).realms], [null]);
  W.save(n, { ...sys, edits: [{ path: 'races', value: ['human'] }, { path: 'state.0.name', value: 'The Compact' }] }, lib);
  assert.equal((await N.view(n, sys.id, lib)).realms.realms[0].name, 'The Compact');
});

test('the map tints every cell of a state in its colour', () => {
  const base = colours(planet, 'biome', biomes), out = tinted(planet, base, four.state, () => '#ff0000'), i = four.state.findIndex(Boolean), free = four.state.indexOf(0);
  assert.ok(out[i * 3] > out[i * 3 + 1]);
  assert.deepEqual([...out.slice(free * 3, free * 3 + 3)], [...base.slice(free * 3, free * 3 + 3)]);
});
