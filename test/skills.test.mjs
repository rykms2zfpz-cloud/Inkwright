// The skills of a novel (Builders M14 item 10, ADR 075): ready-made ones from the power system plus the author's own.
import { test, afterAll } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const skills = require('../electron/builders/skills.cjs');
const powers = require('../electron/builders/powers.cjs');
const sheets = require('../electron/builders/sheets.cjs');
const { createNovel } = require('../electron/core/novel.cjs');
const lib = require('../electron/builders/templates.cjs').loadAll();

const { treeLayout, timeline } = await import('../src/skillTree.js');

const dirs = [];
afterAll(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });
const temp = (...ids) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-skills-')); dirs.push(d); const n = createNovel(d, 'Skills'); if (ids.length) powers.start(n, { ids }, lib); return n; };
const file = n => path.join(n.dir, 'inkwright', 'powers', 'skills.json');

test('without a power system there are no ready-made skills; looking makes no file', () => {
  const n = temp(), l = skills.library(n, lib);
  assert.deepEqual([l.system, l.skills, l.problem], [null, [], null]);
  assert.equal(fs.existsSync(file(n)), false);
  assert.equal(skills.save(n, { name: 'Whistle' }, lib).id, 'own-whistle');
  assert.equal(skills.library(n, lib).skills.length, 1);
});

test('every id is unique and every link leads somewhere, for all systems together', () => {
  const all = skills.readyMade([...lib.powerSystems.keys()], lib), ids = new Set(all.map(k => k.id));
  assert.equal(ids.size, all.length);
  for (const k of all) for (const x of [...k.evolvesInto, ...k.prerequisites.skills]) assert.ok(ids.has(x), `${k.id} → ${x}`);
  // an id means the same skill whatever the novel combines
  for (const sys of lib.powerSystems.keys()) for (const k of skills.readyMade([sys], lib)) assert.equal(all.find(x => x.id === k.id).name, k.name);
});

test('ready-made skills follow the power system; a rank the ladder lacks is said, not hidden', () => {
  const l = skills.library(temp('litrpg-system', 'cultivation'), lib);
  assert.equal(l.skills.length, lib.skills.get('litrpg-system').length + lib.skills.get('cultivation').length);
  const qi = l.skills.find(k => k.id === 'qi-blade');
  assert.deepEqual([qi.rank, qi.was], ['', 'Qi Condensation']);
  assert.equal(l.skills.at(0).rank, l.ranks[0].id, 'lowest rank first');
});

test('own skills: added, a ready-made one changed and changed back; the shipped library stays as it was', () => {
  const n = temp('cultivation'), shipped = JSON.stringify(lib.skills.get('cultivation'));
  const a = skills.save(n, { name: 'Lamplight Step', rank: 'mortal', effect: 'Steps from light to light.', limits: ['not by day', ' '], evolvesInto: ['qi-blade'] }, lib);
  assert.deepEqual([a.id, a.limits], ['own-lamplight-step', ['not by day']]);
  assert.equal(skills.save(n, { name: 'Lamplight Step' }, lib).id, 'own-lamplight-step-2');
  const qi = skills.library(n, lib).skills.find(k => k.id === 'qi-blade');
  skills.save(n, { ...qi, effect: 'Mine now.' }, lib);
  const changed = skills.library(n, lib).skills.find(k => k.id === 'qi-blade');
  assert.deepEqual([changed.effect, changed.own, changed.changed], ['Mine now.', true, true]);
  skills.remove(n, 'qi-blade', lib);
  assert.equal(skills.library(n, lib).skills.find(k => k.id === 'qi-blade').effect, qi.effect);
  assert.deepEqual(skills.library(n, lib).skills.find(k => k.id === a.id).evolvesInto, ['qi-blade'], 'links to it stay');
  assert.equal(JSON.stringify(lib.skills.get('cultivation')), shipped);
  assert.throws(() => skills.save(n, { name: ' ' }, lib), /a name/);
  assert.throws(() => skills.save(n, { ...a, evolvesInto: [a.id] }, lib), /itself/);
});

test('a skill someone has is not deleted; the sheet keeps chapter ranges', () => {
  const n = temp('aura'), k = skills.save(n, { name: 'Ember Cut' }, lib);
  sheets.save(n, { schemaVersion: 1, id: 'mara', name: 'Mara', ancestry: [{ race: 'human', share: 1 }], skills: [{ skill: k.id, status: 'known', fromChapter: 3, untilChapter: 9 }] }, lib);
  assert.throws(() => skills.remove(n, k.id, lib), /Mara has this skill/);
  assert.deepEqual(sheets.get(n, 'mara').skills[0], { skill: k.id, status: 'known', fromChapter: 3, untilChapter: 9 });
  sheets.save(n, { ...sheets.get(n, 'mara'), skills: [] }, lib);
  skills.remove(n, k.id, lib);
  assert.equal(skills.library(n, lib).skills.some(x => x.id === k.id), false);
});

test('a file this version can’t read is reported and never overwritten', () => {
  const n = temp('aura');
  fs.writeFileSync(file(n), JSON.stringify({ schemaVersion: 99, skills: [] }));
  assert.match(skills.library(n, lib).problem, /newer version/);
  assert.throws(() => skills.save(n, { name: 'X' }, lib), /newer version/);
  assert.equal(JSON.parse(fs.readFileSync(file(n), 'utf8')).schemaVersion, 99);
});

test('tree: what leads to a skill always stands left of it; nothing overlaps; only the character’s trees unless asked', () => {
  for (const sys of lib.powerSystems.keys()) {
    const l = skills.library(temp(sys), lib), g = treeLayout(l.skills, l.ranks, new Set(), true), at = new Map(g.nodes.map(n => [n.id, n]));
    assert.equal(new Set(g.nodes.map(n => `${n.x} ${n.y}`)).size, g.nodes.length, sys);
    for (const k of g.links) assert.ok(at.get(k.from).x < at.get(k.to).x, `${sys}: ${k.from} → ${k.to}`);
  }
  const l = skills.library(temp('cultivation'), lib), g = treeLayout(l.skills, l.ranks, new Set(['qi-blade']), false);
  assert.equal(g.trees, 1);
  assert.ok(g.nodes.some(n => n.id === 'sword-intent') && g.links.some(k => k.from === 'qi-blade' && k.to === 'sword-intent' && k.kind === 'becomes'));
});

test('tree: a circle the author made does not hang', () => {
  const k = (id, to) => ({ id, name: id, rank: '', evolvesInto: [to], prerequisites: { skills: ['gone'] } });
  assert.equal(treeLayout([k('a', 'b'), k('b', 'a')], [], new Set(), true).nodes.length, 2);
});

test('timeline: bars and arcs on one scale; what an arc brings', () => {
  const t = timeline([{ skill: 'b', status: 'planned', fromChapter: 11, untilChapter: 15 }, { skill: 'a', status: 'known' }], id => id.toUpperCase(),
    [{ name: 'Ash', from: 1, to: 10 }, { from: 11, to: 20 }], 4);
  assert.deepEqual([t.end, t.written], [20, 20]);
  assert.deepEqual(t.rows.map(r => [r.name, r.left, r.width, r.open]), [['A', 0, 100, true], ['B', 50, 25, false]]);
  assert.deepEqual(t.arcs.map(a => [a.title, a.left, a.gains]), [['Ash', 0, []], ['Arc 2', 50, ['B']]]);
  const none = timeline([{ skill: 'z', status: 'planned' }, { skill: 'y', status: 'locked' }, { skill: 'a', status: 'known' }], x => x, [{ from: 1, to: 5 }], 0);
  assert.deepEqual(none.rows.map(r => [r.name, r.undated]), [['a', false], ['y', true], ['z', true]]);
  assert.deepEqual(none.arcs[0].gains, [], 'no arc brings a skill without a chapter');
  const wrong = timeline([{ skill: 'a', status: 'known', fromChapter: 9, untilChapter: 2 }], x => x, [], 0);
  assert.ok(wrong.rows[0].width > 0 && wrong.rows[0].left + wrong.rows[0].width <= 100);
});
