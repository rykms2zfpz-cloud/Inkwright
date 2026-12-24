// S8 (ADR 138): the maps up to a chapter, and a map for readers that holds nothing they have not read.
import { test, afterAll } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { forReaders, whenOf } = await import('../src/worldMap.js');
const { pathOn } = await import('../src/regionMap.js');
const { known } = require('../electron/world/known.cjs');
const world = require('../electron/world/store.cjs');
const { save } = require('../electron/world/path.cjs');
const { createNovel } = require('../electron/core/novel.cjs');
const lib = require('../electron/builders/templates.cjs').loadAll();

const dirs = [];
afterAll(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });

test('the path on a region: stops in it or inside one of its towns, up to a chapter', () => {
  const m = { towns: [{ id: 'ald', key: 1, x: 10, y: 20 }, { id: 'vey', key: 2, x: 50, y: 60 }, { key: 3, x: 0, y: 0 }] };
  const nodes = [{ id: 'land', parent: 'w' }, { id: 'ald', parent: 'land', name: 'Ald' }, { id: 'inn', parent: 'ald', name: 'The inn' }, { id: 'vey', parent: 'land', name: 'Vey' }, { id: 'far', parent: 'w' }];
  const stops = [{ place: 'ald', from: 1, to: 2 }, { place: 'inn', from: 3 }, { place: 'vey', from: 5 }, { place: 'far', from: 6 }, { place: 'ald', from: 8 }, { place: 'vey' }];
  const r = pathOn(m, 'land', nodes, stops, null);
  assert.equal(r.last, 8);
  assert.deepEqual(r.towns.map(t => [t.key, t.name, t.when]), [[1, 'Ald', [1, 3, 8]], [2, 'Vey', [5]]]);
  assert.deepEqual(r.lines, [[[10, 20], [50, 60]], [[10, 20], [50, 60]]], 'the way out of the region is not drawn as a way inside it');
  const early = pathOn(m, 'land', nodes, stops, 4);
  assert.deepEqual([early.towns.map(t => t.key), early.lines, early.last], [[1], [], 8]);
  assert.deepEqual(pathOn(m, 'land', nodes, [], null), { towns: [], lines: [], last: 0 });
});

const place = (id, up, scale, more = {}) => ({ id, up, scale, x: 0.1, y: 0, r: 0.2, km: 5, tall: 1, round: true, sure: true, colour: '#123456', name: `SECRET ${id}`, what: 'Planet · SECRET kind', canon: true, notes: 'SECRET notes', laws: ['SECRET law'], lives: ['SECRET people'],
  chapters: [{ when: 'Chapter 1', goal: 'SECRET goal' }], ideas: [{ title: 'SECRET idea', text: 'SECRET' }], ways: [], pics: { land: 'data:land', states: 'data:SECRET', magic: 'data:SECRET' }, lines: [{ kind: 'river', w: 1, at: [0, 0] }, { kind: 'road', w: 1, at: [9, 9] }], names: [{ name: 'SECRET town' }], future: 'SECRET field of a later version', ...more });

test('for readers: only known places and what is around them; nothing else of the file goes along', () => {
  const data = { places: [place('u', -1, 'universe'), place('hidden', 0, 'plane'), place('sys', 0, 'system', { warm: [0.1, 0.2], sun: '#ffffff', orbits: [{ r: 0.1, turn: 0, belt: false }, { r: 0.5, turn: 0.3, belt: false, name: 'SECRET moon', note: 'SECRET' }] }),
    place('earth', 2, 'body', { name: 'Saltmere', ways: [1] }), place('inn', 3, 'site')] };
  const r = forReaders(data, new Set(['earth']), [{ place: 'earth', from: 1, to: 9 }, { place: 'inn', from: 2 }, { place: 'earth', from: 7 }, { place: 'earth' }], 5);
  assert.deepEqual(r.places.map(p => [p.name, p.up, p.what]), [['Universe', -1, 'Universe'], ['Star system', 0, 'Star system'], ['Saltmere', 1, 'Planet or moon']], 'a place around it is there, but not its name');
  assert.doesNotMatch(JSON.stringify(r), /SECRET/);
  assert.deepEqual(r.places[1].orbits, [{ r: 0.1, turn: 0, belt: false }], 'only the orbit of a planet that is shown');
  assert.deepEqual([r.places[2].pics, r.places[2].lines.map(l => l.kind), r.places[2].ways, r.places[2].id], [{ land: 'data:land' }, ['river'], [], undefined]);
  assert.deepEqual([r.stops, r.when, r.places[2].chapters], [[2], [1], [{ when: 'Chapters 1 to 5', goal: '' }]], 'no later chapter shows, and no stop without a chapter');
  assert.throws(() => forReaders(data, new Set(), [], 5), /no place/i);
});

test('when: one chapter, several, or none said', () => {
  assert.deepEqual([whenOf(3), whenOf(3, 3), whenOf(3, 5), whenOf(3, 2), whenOf()], ['Chapter 3', 'Chapter 3', 'Chapters 3 to 5', 'Chapter 3', 'On the path']);
});

test('what readers know: visited or named by that chapter, as it is written, and not in a hidden comment', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-known-')); dirs.push(dir);
  const n = createNovel(dir, 'Known'), { nodes } = world.start(n, { cosmology: 'single-world', preset: 'classic-high-fantasy', world: 'Saltmere' }, lib), body = nodes.find(x => x.scale === 'body');
  const add = name => world.add(n, { parent: body.id, scale: 'settlement', name }, lib).id, [vey, old, hope, port] = ['Vey', 'Old Vey', 'Hope', 'Port Nine'].map(add);
  const write = (i, text) => n.write(`Chapters/0${i} Part.md`, `# Part ${i}\n\n${text}\n`);
  for (const c of n.chapters()) fs.rmSync(path.join(n.root, c.path));
  write(1, 'They had hope. <!-- Port Nine burns later --> The road led to Old Vey’s gate.'); write(2, 'Then VEY itself.'); write(3, 'Port Nine at last.');
  save(n, { who: '', stops: [{ id: 'a', place: hope, from: 2, to: 9 }, { id: 'b', place: body.id }, { id: 'c', place: 'gone', from: 1 }] });
  const at = k => Object.fromEntries(known(n, k).places.map(p => [p.id, [p.chapter, p.how]]));
  assert.deepEqual(at(1), { [old]: [1, 'named'] }, '“hope” is a word, and Old Vey is not Vey');
  assert.deepEqual(at(2), { [old]: [1, 'named'], [vey]: [2, 'named'], [hope]: [2, 'visited'] });
  assert.deepEqual(at(3)[port], [3, 'named']);
  assert.deepEqual([known(n, 2).chapters, known(n, 2).upTo, known(n, 99).upTo, known(n, 0).upTo], [3, 2, 3, 1]);
  assert.deepEqual(known(n, 2).stops, [{ place: hope, from: 2, to: 9 }]);
});
