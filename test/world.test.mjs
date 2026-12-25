// The Universe Builder's tree (M16 item 19, ADR 078): places, seeds and laws that come down from the parent.
import { test, afterAll } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const world = require('../electron/world/store.cjs');
const { rng, childSeed } = require('../electron/world/rng.cjs');
const { createNovel } = require('../electron/core/novel.cjs');
const lib = require('../electron/builders/templates.cjs').loadAll();

const dirs = [];
const temp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-world-')); dirs.push(d); return createNovel(d, 'Worlds'); };
afterAll(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });
const begin = (n, o = {}) => world.start(n, { cosmology: 'single-world', preset: 'classic-high-fantasy', world: 'Saltmere', ...o }, lib).nodes;
const at = (n, name) => world.list(n).nodes.find(x => x.name === name);
const laws = (n, id) => world.lawsAt(world.list(n).nodes, id, lib).laws.map(l => l.id);

test('random numbers: the same seed gives the same numbers on every machine', () => {
  const r = rng(42);
  assert.deepEqual([r(), r(), r()].map(x => Math.round(x * 1e6)), [601104, 448291, 852466]);
  assert.equal(childSeed(7, 'body:0'), childSeed(7, 'body:0'));
  assert.equal(new Set(Array.from({ length: 2000 }, (_, i) => childSeed(7, i))).size, 2000);
});

test('every cosmology with every set of laws starts a universe that reads back in order', () => {
  for (const c of lib.cosmologies.values()) {
    const n = temp(), nodes = begin(n, { cosmology: c.id, preset: [...lib.lawPresets.keys()][dirs.length % lib.lawPresets.size] });
    assert.equal(nodes.length, c.layers.length + 3, c.id);
    assert.deepEqual([nodes[0].scale, nodes[0].parent, world.list(n).problems], ['universe', null, []]);
    nodes.forEach((x, i) => assert.ok(!i || nodes.findIndex(p => p.id === x.parent) < i, 'the parent comes first'));
    assert.equal(nodes.flatMap(x => x.links).length, c.connections.length);
  }
});

test('the same title or seed gives the same seeds; a second start is refused', () => {
  const a = temp(), b = temp();
  assert.deepEqual(begin(a).map(x => x.seed), begin(b).map(x => x.seed));
  assert.notDeepEqual(begin(temp(), { seed: 5 }).map(x => x.seed), world.list(a).nodes.map(x => x.seed));
  assert.throws(() => begin(a), { code: 'WORLD_EXISTS' });
  assert.throws(() => world.start(temp(), { cosmology: 'nope', preset: 'earth-like' }, lib), /Pick how/);
});

test('laws come down the tree; a place can switch one off, set another, or change its numbers', () => {
  const n = temp(); begin(n);
  const body = at(n, 'Saltmere'), system = at(n, 'Home system');
  assert.ok(laws(n, body.id).includes('ley-lines'));
  world.save(n, { ...system, without: ['ley-lines'], laws: ['low-gravity'], params: { 'seasons.tiltDeg': 40 } }, lib);
  const here = world.lawsAt(world.list(n).nodes, body.id, lib);
  assert.ok(!laws(n, body.id).includes('ley-lines') && !laws(n, body.id).includes('standard-gravity'), 'low gravity replaces standard gravity');
  assert.deepEqual(here.laws.find(l => l.id === 'low-gravity'), { id: 'low-gravity', from: system.id, params: { gravityG: 0.5 } });
  assert.deepEqual(here.laws.find(l => l.id === 'seasons'), { id: 'seasons', from: system.id, params: { tiltDeg: 40 } });
  assert.deepEqual(world.lawsAt(world.list(n).nodes, system.id, lib).off, ['ley-lines']);
  world.save(n, { ...body, laws: ['ley-lines'] }, lib);
  assert.ok(laws(n, body.id).includes('ley-lines') && !laws(n, system.id).includes('ley-lines'));
  assert.equal(lib.laws.get('seasons').params.tiltDeg, 23, 'the library is not changed');
});

test('adding: only inside a larger place, with an own id; saving keeps where it stands and what a newer version wrote', () => {
  const n = temp(); begin(n);
  const body = at(n, 'Saltmere'), r1 = world.add(n, { parent: body.id, scale: 'region', name: 'Übersee' }), r2 = world.add(n, { parent: body.id, scale: 'region', name: 'Übersee' });
  assert.deepEqual([r1.id, r2.id], ['ubersee', 'ubersee-2']);
  assert.notEqual(r1.seed, r2.seed);
  assert.throws(() => world.add(n, { parent: r1.id, scale: 'body', name: 'Moon' }), /inside a larger one/);
  assert.throws(() => world.add(n, { parent: r1.id, scale: 'site', name: '  ' }), /name first/);
  const f = path.join(n.dir, 'inkwright', 'world', `${r1.id}.json`);
  fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f, 'utf8')), fromTheFuture: 1 }));
  const s = world.save(n, { ...r1, name: '', notes: 'Cold.', parent: 'elsewhere', scale: 'site', laws: ['no-such-law', 'dead-zones'] }, lib);
  assert.deepEqual([s.name, s.notes, s.parent, s.scale, s.laws, s.fromTheFuture], ['Übersee', 'Cold.', body.id, 'region', ['dead-zones'], 1]);
  assert.throws(() => world.get(n, '../../setup'), { code: 'WORLD_ID' });
});

test('removing takes everything inside along, drops the ways to it, and keeps copies', () => {
  const n = temp(), nodes = begin(n), mortal = at(n, 'Mortal world'), out = mortal.links.map(l => l.to);
  assert.ok(out.length > 1);
  world.remove(n, out[0]);
  assert.deepEqual(at(n, 'Mortal world').links.map(l => l.to), out.slice(1));
  assert.deepEqual(world.remove(n, mortal.id), { removed: 3 });
  assert.equal(world.list(n).nodes.length, nodes.length - 4);
  const copy = fs.readdirSync(n.backupDir).filter(f => f.startsWith('world-removed-')).sort().at(-1);
  assert.equal(fs.readdirSync(path.join(n.backupDir, copy)).length, 3);
});

test('a damaged file is named and left alone; a place without its parent is still shown; a loop does not hang', () => {
  const n = temp(); begin(n);
  const dir = path.join(n.dir, 'inkwright', 'world'), read = id => JSON.parse(fs.readFileSync(path.join(dir, `${id}.json`), 'utf8'));
  fs.writeFileSync(path.join(dir, 'broken.json'), JSON.stringify({ schemaVersion: 99, id: 'broken' }));
  const sys = at(n, 'Home system'), body = at(n, 'Saltmere');
  fs.writeFileSync(path.join(dir, `${sys.id}.json`), JSON.stringify({ ...read(sys.id), parent: body.id }));
  const l = world.list(n);
  assert.deepEqual(l.problems, ['broken']);
  assert.ok(l.nodes.some(x => x.id === body.id));
  assert.ok(world.lawsAt(l.nodes, body.id, lib).laws.length === 0);
  assert.throws(() => begin(n), { code: 'WORLD_EXISTS' });
});

const { planeLayout, rows, inside, SCALES } = await import('../src/world.js');
test('the list and the picture: folded places, no two planes on one spot, heavens above and hells below', () => {
  assert.deepEqual(SCALES.map(s => s.id), world.SCALES, 'the page and the store know the same scales');
  assert.deepEqual(inside('region').map(s => s.id), ['settlement', 'site']);
  for (const c of lib.cosmologies.values()) {
    const nodes = begin(temp(), { cosmology: c.id }), g = planeLayout(nodes, nodes[0].id);
    assert.equal(new Set(g.nodes.map(p => `${p.x} ${p.y}`)).size, c.layers.length, c.id);
    assert.ok(g.edges.length === c.connections.length && g.edges.every(e => e.out && e.in !== e.out));
    if (c.id === 'single-world') assert.ok(g.nodes.find(p => p.kind === 'heaven').y < g.nodes.find(p => p.kind === 'material').y && g.nodes.find(p => p.kind === 'hell').y > g.nodes.find(p => p.kind === 'material').y);
  }
  const nodes = begin(temp()), home = nodes.find(n => n.scale === 'system');
  assert.deepEqual(rows(nodes, new Set([home.parent])).map(r => r.depth), [0, 1, 1, 1, 1]);
  assert.equal(rows(nodes, new Set()).length, nodes.length);
});

test('star systems keep their spots in a galaxy, whatever is added or removed, also in a novel from before (ADR 170)', () => {
  const n = temp(), plane = begin(n).find(x => x.scale === 'plane'), g = world.add(n, { parent: plane.id, scale: 'galaxy', name: 'Milk' });
  const add = (name, scale = 'system') => world.add(n, { parent: g.id, scale, name }), kids = () => world.list(n).nodes.filter(x => x.parent === g.id);
  const where = () => Object.fromEntries(kids().map(k => [k.name, world.spots(kids()).get(k.id)]));
  for (const x of ['A', 'B', 'C']) add(x);
  for (const k of kids()) { const { slot, ...old } = k; n.store(`${world.DIR}/${k.id}.json`, old); }   // as an older version wrote them
  assert.deepEqual(where(), { A: 0, B: 1, C: 2 });
  assert.ok(kids().every(k => k.slot === undefined), 'looking writes nothing');
  add('Rim', 'sector');   // a sector comes first in the list
  assert.deepEqual(where(), { Rim: 3, A: 0, B: 1, C: 2 });
  world.remove(n, at(n, 'A').id);
  assert.deepEqual(where(), { Rim: 3, B: 1, C: 2 });
  world.save(n, { ...at(n, 'B'), name: 'Bee', slot: undefined }, lib); add('D');
  assert.deepEqual(where(), { Rim: 3, Bee: 1, C: 2, D: 0 });
  const twin = at(n, 'C'); n.store(`${world.DIR}/${twin.id}.json`, { ...twin, slot: 1 });   // edited by hand: two on one spot
  assert.equal(new Set(Object.values(where())).size, 4);
  const other = at(n, 'Home system'); assert.equal(other.slot, undefined, 'only a galaxy has spots');
});
