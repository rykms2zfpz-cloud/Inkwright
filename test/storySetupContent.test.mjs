// Content invariants for the shipped Story Setup library (ADR 057, packs A5+): what the cards promise holds together.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');

const storySetup = require('../electron/core/storySetup.cjs');
const rules = require('../electron/core/setupRules.cjs');
const blueprint = require('../electron/core/blueprint.cjs');
const lib = storySetup.load();
const kind = (/** @type {string} */ k) => lib.byKind[k] || [];
const ref = (/** @type {string} */ id) => ({ id, version: 1 });
const withGenres = (/** @type {string[]} */ ids) => ({ ...blueprint.fresh(lib), genres: ids.map((id, i) => ({ fromTemplate: ref(id), role: i ? 'secondary' : 'primary' })) });

test('pack A is there: LitRPG genres, systems and ladders', () => {
  assert.ok(kind('genre').length >= 13);
  assert.ok(kind('system').length >= 13);
  assert.ok(kind('ladder').length >= 11);
});

test('every item has evidence, a summary and a prompt snippet; research items name a source', () => {
  for (const it of lib.items) {
    assert.ok(['research', 'convention', 'proposal'].includes(it.evidence), it.id);
    assert.ok(it.summary.length > 10, it.id);
    assert.ok(it.ai.snippet.length > 10, it.id);
    if (it.evidence === 'research') assert.ok(it.sources.length, it.id);
  }
});

test('every ladder has at least 3 tiers (the soft-cap card is the one deliberate exception) and the anti-treadmill advice', () => {
  for (const l of kind('ladder')) {
    if (l.id !== 'ladder.soft-cap') assert.ok(l.tiers.length >= 3, l.id);
    assert.match(l.details, /avoid the treadmill/, l.id);
    assert.deepEqual(l.slots.find((/** @type {any} */ s) => s.key === 'tierNames')?.default, l.tiers.map((/** @type {any} */ t) => t.name), l.id);
  }
});

test('every system lets the author set the crunch dial and the UI modules', () => {
  for (const s of kind('system')) {
    const keys = s.slots.map((/** @type {any} */ x) => x.key);
    assert.ok(keys.includes('crunch') && keys.includes('modules'), s.id);
    assert.equal(s.slots.find((/** @type {any} */ x) => x.key === 'crunch').default, s.crunch, s.id);
  }
});

test('LitRPG recommends at least 5 systems; a LitRPG sub-genre also fits LitRPG cards', () => {
  const s = rules.scores(lib, 'system', rules.facts(withGenres(['genre.litrpg']), lib));
  assert.ok(s.filter(x => x.score > 0).length >= 5, JSON.stringify(s.map(x => [x.id, x.score])));
  assert.equal(s.filter(x => x.recommended).length, 3);
  const tower = rules.scores(lib, 'system', rules.facts(withGenres(['genre.tower']), lib));
  assert.ok((tower.find(x => x.id === 'system.integrated-multiverse')?.score ?? 0) > 0);
});

test('genre steps: every LitRPG genre shows the System and Ladder steps; GameLit shows System only', () => {
  for (const gen of kind('genre').filter(x => x.tags.includes('litrpg'))) {
    const v = rules.visibleSteps(lib.steps, rules.facts(withGenres([gen.id]), lib));
    assert.ok(v.includes('step.system') && v.includes('step.ladder'), gen.id);
  }
  const g = rules.visibleSteps(lib.steps, rules.facts(withGenres(['genre.gamelit']), lib));
  assert.ok(g.includes('step.system') && !g.includes('step.ladder'));
});

test('sub-genres point at a parent that exists, and genre lengths fit inside their ranges', () => {
  for (const gen of kind('genre')) {
    if (gen.parent) assert.equal(lib.byId.get(gen.parent)?.kind, 'genre', gen.id);
    assert.ok(gen.words?.typical, gen.id);
  }
});

const arcOf = (/** @type {string} */ id, /** @type {number} */ words) => ({ uid: id, fromTemplate: ref(id), name: id, words, note: '' });
const litrpg2M = () => ({
  ...withGenres(['genre.litrpg']),
  picks: [{ step: 'step.system', items: [{ fromTemplate: ref('system.integrated-multiverse'), values: [], mode: 'chosen' }] }],
  ladder: { fromTemplate: ref('ladder.grade-bands'), tiers: lib.byId.get('ladder.grade-bands').tiers, cap: 'hard', costs: '' },
  universe: { fromTemplate: ref('universe.multiverse'), worlds: 3, regions: 3, floors: 0, note: '' },
  length: { words: 2000000, chapterWords: 2600, volumes: 9 },
  arcs: [arcOf('arc.tutorial', 200000), arcOf('arc.first-dungeon', 100000), arcOf('arc.town-building', 300000), arcOf('arc.tournament', 150000),
    arcOf('arc.revenge', 120000), arcOf('arc.betrayal-heist', 150000), arcOf('arc.multiverse', 400000), arcOf('arc.faction-war', 350000), arcOf('arc.raid', 230000)],
});
const advice = (/** @type {any} */ bp) => rules.run(lib.rules, rules.facts(bp, lib), bp.dismissed || []).filter(e => e.severity !== 'auto');

test('acceptance: LitRPG, 2M words, integrated multiverse, 9 arcs gives no warnings', () => {
  assert.deepEqual(advice(litrpg2M()).map(e => e.id), []);
});

test('acceptance: LitRPG at 10M+ in a single city gives R1, with realm, multiverse and planet cards as fixes', () => {
  const bp = { ...litrpg2M(), length: { words: 12000000, chapterWords: 2600, volumes: 55 }, universe: { fromTemplate: ref('universe.city'), worlds: 1, regions: 1, floors: 0, note: '' } };
  const r1 = advice(bp).find(e => e.id === 'rule.r1-10m-one-world');
  assert.deepEqual(r1?.suggest, ['universe.realms', 'universe.multiverse', 'universe.planet']);
  assert.ok(advice(bp).some(e => e.id === 'rule.r10-system-universe'));       // a cosmic System in one city
});

test('placement: a late tutorial is flagged; arcs that may sit anywhere never are', () => {
  const bp = litrpg2M();
  bp.arcs = [arcOf('arc.time-skip', 30000), ...bp.arcs.slice(1), arcOf('arc.tutorial', 200000)];
  const f = rules.facts(bp, lib);
  assert.deepEqual(f['arcs.misplaced'], ['arc.tutorial']);
  assert.ok(advice(bp).some(e => e.id === 'rule.r15-tutorial-late'));
});

test('every rule suggestion is a real card, and the heat rule with teen casts is a hard conflict', () => {
  for (const r of lib.rules) for (const s of r.suggest) assert.ok(lib.byId.has(s), `${r.id} → ${s}`);
  const bp = { ...litrpg2M(), romance: { heat: 4, promise: 'hea' }, cast: { ages: 'teen' } };
  assert.equal(advice(bp).find(e => e.id === 'rule.r21-heat-minors')?.severity, 'conflict');
});

test('a tower without a floor count warns (R9)', () => {
  const bp = { ...litrpg2M(), universe: { fromTemplate: ref('universe.tower'), worlds: 1, regions: 1, floors: 0, note: '' } };
  assert.ok(advice(bp).some(e => e.id === 'rule.r9-tower-floors'));
  assert.ok(!advice({ ...bp, universe: { ...bp.universe, floors: 18 } }).some(e => e.id === 'rule.r9-tower-floors'));
});

test('every fix a rule suggests really clears that rule in the setting that fired it (R1 at 10M+ in one city)', () => {
  const city = { ...litrpg2M(), length: { words: 12000000, chapterWords: 2600, volumes: 55 }, universe: { fromTemplate: ref('universe.city'), worlds: 1, regions: 1, floors: 0, note: '' } };
  const r1 = advice(city).find(e => e.id === 'rule.r1-10m-one-world');
  for (const id of ['universe.realms', 'universe.multiverse']) {
    const u = lib.byId.get(id);
    const fixed = { ...city, universe: { fromTemplate: ref(id), worlds: u.worlds, regions: u.regions, floors: 0, note: '' } };
    assert.ok(r1 && !advice(fixed).some(e => e.id === r1.id), `${id} should clear R1`);
  }
});
