// The novel's power system (Builders M14 item 8, ADR 074): started from templates, combined, edited, stored in one file.
import { test, afterAll } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const powers = require('../electron/builders/powers.cjs');
const { createNovel } = require('../electron/core/novel.cjs');
const lib = require('../electron/builders/templates.cjs').loadAll();
const setupLib = require('../electron/core/storySetup.cjs').load();
const LITRPG = JSON.parse(fs.readFileSync('test/fixtures/litrpg-blueprint.json', 'utf8'));

const { checkSystem, layout } = await import('../src/powersCheck.js');
const { addEntry } = await import('../src/powers.js');

const dirs = [];
afterAll(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });
const temp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-powers-')); dirs.push(d); return createNovel(d, 'Powers'); };
const file = n => path.join(n.dir, 'inkwright', 'powers', 'system.json');

test('applying a template copies it into the novel; edits persist; the shipped template stays as it was', () => {
  const n = temp();
  const shipped = JSON.stringify(lib.powerSystems.get('cultivation'));
  assert.deepEqual(powers.get(n), { system: null, problem: null });
  assert.equal(fs.existsSync(file(n)), false, 'looking makes no file');
  const s = powers.start(n, { ids: ['cultivation'] }, lib);
  assert.deepEqual([s.name, s.from, s.ranks.length], ['Cultivation', ['cultivation'], 9]);
  s.ranks[0].name = 'Unlit'; s.costs.push('One memory', '  '); s.future = { kept: true };
  powers.save(n, s);
  const back = powers.get(n).system;
  assert.deepEqual([back.ranks[0].name, back.costs.at(-1), back.future], ['Unlit', 'One memory', { kept: true }]);
  assert.equal(JSON.stringify(lib.powerSystems.get('cultivation')), shipped);
});

test('every template, and every pair the library says goes well together, can be started from', () => {
  for (const p of lib.powerSystems.values()) for (const ids of [[p.id], ...p.combinesWellWith.map(c => [p.id, c])]) {
    const s = powers.combine(ids, undefined, lib);
    for (const k of ['energy', 'conduits', 'ranks', 'affinities', 'rules']) assert.equal(new Set(s[k].map(x => x.id)).size, s[k].length, `${ids}: ${k} ids are unique`);
  }
});

test('combining: one ladder, chosen by the author; everything else is joined, nothing twice', () => {
  const c = lib.powerSystems.get('cultivation'), l = lib.powerSystems.get('litrpg-system');
  const s = powers.combine(['cultivation', 'litrpg-system'], 'litrpg-system', lib);
  assert.deepEqual([s.name, s.ladder, s.ranks.map(r => r.id)], ['Cultivation + LitRPG system', 'litrpg-system', l.ranks.map(r => r.id)]);
  assert.equal(powers.combine(['cultivation', 'litrpg-system'], undefined, lib).ranks.length, c.ranks.length);
  const fire = s.affinities.find(a => a.id === 'fire');
  assert.equal(fire.name, c.affinities.find(a => a.id === 'fire').name, 'the first one’s words');
  for (const p of [c, l]) for (const o of p.affinities.find(a => a.id === 'fire').opposes) assert.ok(fire.opposes.includes(o));
  assert.equal(s.affinities.length, new Set([...c.affinities, ...l.affinities].map(a => a.id)).size);
  for (const p of [c, l]) for (const r of p.rules) assert.ok(s.rules.some(x => x.text === r.text), r.text);
  assert.throws(() => powers.combine(['no-such'], undefined, lib), /Pick at least one/);
});

test('an existing system is only replaced when the author says so, and a copy is kept', () => {
  const n = temp();
  powers.save(n, { ...powers.start(n, { ids: ['aura'] }, lib), name: 'Mine' });
  assert.throws(() => powers.start(n, { ids: ['divine'] }, lib), /already has a power system/);
  assert.equal(powers.get(n).system.name, 'Mine');
  powers.start(n, { ids: ['divine'], replace: true }, lib);
  assert.equal(powers.get(n).system.from[0], 'divine');
  const copy = fs.readdirSync(n.backupDir).find(f => f.startsWith('powers-system-replaced-'));
  assert.equal(JSON.parse(fs.readFileSync(path.join(n.backupDir, copy), 'utf8')).name, 'Mine');
});

test('saving: half-filled entries are allowed, ranks are numbered by place, a removed affinity is not referred to', () => {
  const n = temp();
  const s = powers.start(n, { ids: ['cultivation'] }, lib);
  s.ranks.reverse(); s.ranks.push({ id: 'rank-new', name: '' });
  s.affinities = s.affinities.filter(a => a.id !== 'fire');
  const r = powers.save(n, s);
  assert.deepEqual(r.ranks.map(x => x.order), r.ranks.map((_, i) => i));
  assert.ok(r.affinities.every(a => !a.opposes.includes('fire') && a.combines.every(c => c.with !== 'fire')));
  assert.throws(() => powers.save(n, { ...s, rules: [{ id: 'x', kind: 'maybe' }] }), /can't be saved/);
});

test('a file this version can’t read is reported and never replaced by accident', () => {
  const n = temp();
  fs.mkdirSync(path.dirname(file(n)), { recursive: true });
  fs.writeFileSync(file(n), JSON.stringify({ schemaVersion: 99, name: 'Later' }));
  const g = powers.get(n);
  assert.equal(g.system, null);
  assert.match(g.problem, /newer version/);
  assert.equal(g.locked, true);
  assert.throws(() => powers.start(n, { ids: ['aura'] }, lib), /already has/);
});

test('a damaged file without a backup is kept aside, and the author can start again', () => {
  const n = temp();
  fs.mkdirSync(path.dirname(file(n)), { recursive: true });
  fs.writeFileSync(file(n), '{ "name": "Mi');
  const g = powers.get(n);
  assert.deepEqual([g.system, g.locked], [null, undefined]);
  assert.match(g.problem, /damaged/);
  assert.ok(fs.readdirSync(path.dirname(file(n))).some(f => f.includes('.corrupt-')));
  assert.equal(powers.start(n, { ids: ['aura'] }, lib).name, 'Aura and battle spirit');
});

test('suggestions come from the story setup', () => {
  const c = powers.choices(lib, LITRPG, setupLib);
  assert.equal(c.templates.length, 12);
  assert.deepEqual(c.suggested, ['litrpg-system']);
  assert.deepEqual(powers.choices(lib, null, setupLib).suggested, []);
});

const { templates } = powers.choices(lib, null, setupLib);
const texts = s => checkSystem(s, templates).map(f => f.text).join('\n');

test('rule check: the templates have nothing to settle; opposed affinities that combine are a question, asked once', () => {
  for (const p of lib.powerSystems.values()) assert.deepEqual(checkSystem(powers.combine([p.id], undefined, lib), templates).filter(f => f.level === 'fix'), [], p.id);
  assert.equal(texts(powers.combine(['cultivation'], undefined, lib)).match(/Yin and Yang are opposed/g).length, 1);
});

test('rule check: rank order, doubles, empty entries, no hard rule; power without a price is fine (F5)', () => {
  const s = powers.combine(['cultivation'], undefined, lib);
  const swapped = structuredClone(s); [swapped.ranks[5], swapped.ranks[6]] = [swapped.ranks[6], swapped.ranks[5]];
  const f = checkSystem(swapped, templates).find(x => x.level === 'fix');
  assert.deepEqual([f.part, f.index], ['ranks', 6]);
  assert.match(f.text, /Nascent Soul stands above Soul Transformation but lives shorter/);
  const t = texts({ ...s, energy: [], costs: [' '], rules: [{ id: 'r', kind: 'soft', text: '' }], ranks: [...s.ranks, { ...s.ranks[8], id: 'x', threshold: '' }] });
  for (const re of [/Nothing powers/, /no hard rule/, /A rule is empty/, /“Immortal Ascension” is there twice/, /what it takes to reach Immortal Ascension/]) assert.match(t, re);
});

test('a rank added on top is not reported as out of order', () => {
  const s = addEntry(powers.combine(['cultivation'], undefined, lib), 'ranks');
  assert.doesNotMatch(texts(s), /lives shorter/);
  assert.match(texts(s), /A rank has no name/);
});

test('rule check: ready-made skills whose rank the ladder does not have', () => {
  const count = lib.skills.get('cultivation').length;
  assert.match(texts(powers.combine(['litrpg-system', 'cultivation'], undefined, lib)), new RegExp(`The ${count} ready-made skills of Cultivation belong to ranks`));
  assert.doesNotMatch(texts(powers.combine(['cultivation'], undefined, lib)), /ready-made/);
  assert.match(texts({ ...powers.combine(['cultivation'], undefined, lib), from: [] }), /no ready-made skills/);
});

test('picture: every entry has its place, no two on top of each other; lines only for what the data says', () => {
  for (const ids of [['cultivation'], ['cultivation', 'litrpg-system'], ['aura']]) {
    const s = powers.combine(ids, undefined, lib), g = layout(s);
    assert.equal(g.nodes.length, 5 + ['energy', 'conduits', 'ranks', 'affinities', 'rules'].reduce((n, k) => n + s[k].length, 0));
    assert.equal(new Set(g.nodes.map(n => n.x + ' ' + n.y)).size, g.nodes.length);
    const have = new Set(g.nodes.map(n => n.id));
    assert.ok(g.edges.every(e => have.has(e.from) && have.has(e.to)));
    assert.equal(new Set(g.edges.map(e => e.id)).size, g.edges.length);
    assert.equal(g.edges.filter(e => e.kind === 'climb').length, s.ranks.length - 1);
  }
  assert.deepEqual(layout({ energy: [], conduits: [], ranks: [], affinities: [], rules: [] }), { nodes: [], edges: [] });
});
