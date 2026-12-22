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
