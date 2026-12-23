// The wizard's compatibility engine (ADR 057): every operator, missing facts, dismissed and auto rules, step
// visibility, card scores, the shipped rules on fixture Blueprints, and properties that hold for any input.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fc = require('fast-check');

const R = require('../electron/core/setupRules.cjs');
const storySetup = require('../electron/core/storySetup.cjs');
const shipped = storySetup.load();

// A small in-memory library: the content packs (A5, A6) are not shipped yet.
const it = (/** @type {any} */ o) => ({ tags: [], genres: [], affinity: [], requires: [], excludes: [], ...o });
const items = [
  it({ id: 'genre.litrpg', kind: 'genre', name: 'LitRPG', tags: ['litrpg', 'system'] }),
  it({ id: 'genre.cozy', kind: 'genre', name: 'Cozy', tags: ['cozy'] }),
  it({ id: 'system.multiverse', kind: 'system', name: 'Multiverse system', crunch: 'balanced', tags: ['system'], affinity: [{ tag: 'litrpg', weight: 2 }], genres: ['genre.litrpg'] }),
  it({ id: 'system.shop', kind: 'system', name: 'Shop', crunch: 'crunchy', affinity: [{ tag: 'cozy', weight: -2 }], excludes: ['tag:cozy'] }),
  it({ id: 'system.hidden', kind: 'system', name: 'Hidden', crunch: 'light', words: { min: 5000000 } }),
  it({ id: 'universe.city', kind: 'universe', name: 'Single city', scope: 'city' }),
  it({ id: 'arc.tutorial', kind: 'arc', name: 'Tutorial', words: { typical: 200000 }, placement: { from: 0, to: 0.1, typical: 0.02 } }),
  it({ id: 'arc.town', kind: 'arc', name: 'Town', words: { typical: 250000 }, placement: { from: 0.1, to: 0.7, typical: 0.3 } }),
  it({ id: 'arc.ascension', kind: 'arc', name: 'Ascension', words: { typical: 100000 }, placement: { from: 0.3, to: 0.8, typical: 0.55 }, expands: true }),
  ...shipped.byKind.length,
];
/** @type {Record<string, any[]>} */
const byKind = {};
for (const x of items) (byKind[x.kind] ||= []).push(x);
const lib = { byId: new Map(items.map(x => [x.id, x])), byKind };

const ref = (/** @type {string} */ id) => ({ id, version: 1 });
const bp = (/** @type {any} */ o = {}) => ({
  schemaVersion: 1, genres: [{ fromTemplate: ref('genre.litrpg'), role: 'primary' }], picks: [], arcs: [], pov: 1,
  cast: { ages: 'adult' }, romance: { heat: 0, promise: 'none' }, endingTone: 'bittersweet', tropes: [],
  length: { words: 2000000, chapterWords: 2600, volumes: 9 }, ladder: null, universe: null, ...o,
});
const arc = (/** @type {string} */ id, /** @type {number} */ words) => ({ uid: id, fromTemplate: ref(id), name: id, words });

test('every operator', () => {
  const f = { n: 5, s: 'city', a: ['litrpg', 'tower'] };
  const t = (/** @type {any} */ c) => R.evaluate(c, f);
  assert.ok(t({ fact: 'n', op: 'eq', value: 5 }) && !t({ fact: 'n', op: 'eq', value: '5' }));
  assert.ok(t({ fact: 's', op: 'ne', value: 'planet' }) && !t({ fact: 's', op: 'ne', value: 'city' }));
  assert.ok(t({ fact: 'n', op: 'lt', value: 6 }) && !t({ fact: 'n', op: 'lt', value: 5 }));
  assert.ok(t({ fact: 'n', op: 'lte', value: 5 }) && !t({ fact: 'n', op: 'lte', value: 4 }));
  assert.ok(t({ fact: 'n', op: 'gt', value: 4 }) && !t({ fact: 'n', op: 'gt', value: 5 }));
  assert.ok(t({ fact: 'n', op: 'gte', value: 5 }) && !t({ fact: 'n', op: 'gte', value: 6 }));
  assert.ok(t({ fact: 's', op: 'in', value: ['city', 'academy'] }) && !t({ fact: 's', op: 'in', value: ['tower'] }));
  assert.ok(t({ fact: 's', op: 'nin', value: ['tower'] }) && !t({ fact: 's', op: 'nin', value: ['city'] }));
  assert.ok(t({ fact: 'a', op: 'contains', value: 'tower' }) && !t({ fact: 'a', op: 'contains', value: 'cozy' }));
  assert.ok(t({ fact: 'a', op: 'containsAny', value: ['cozy', 'tower'] }) && !t({ fact: 'a', op: 'containsAny', value: ['cozy'] }));
  assert.ok(t({ fact: 'a', op: 'containsNone', value: ['cozy'] }) && !t({ fact: 'a', op: 'containsNone', value: ['litrpg'] }));
  assert.ok(t({ fact: 'n', op: 'exists' }) && !t({ fact: 'zz', op: 'exists' }) && t({ fact: 'zz', op: 'exists', value: false }));
  assert.ok(t({ all: [{ fact: 'n', op: 'gt', value: 1 }, { not: { fact: 's', op: 'eq', value: 'tower' } }] }));
  assert.ok(t({ any: [{ fact: 'n', op: 'gt', value: 9 }, { fact: 's', op: 'eq', value: 'city' }] }));
  assert.ok(!t({ any: [] }) && !t({ all: [] }));
});

test('a missing fact makes every comparison false, even ne, nin and containsNone', () => {
  for (const op of ['eq', 'ne', 'lt', 'lte', 'gt', 'gte', 'in', 'nin', 'contains', 'containsAny', 'containsNone']) {
    assert.equal(R.evaluate({ fact: 'universe.worlds', op, value: op.includes('n') && op !== 'ne' ? ['x'] : 1 }, {}), false, op);
  }
  assert.equal(R.evaluate({ fact: 'x', op: 'roughly', value: 1 }, { x: 1 }), false);
  assert.equal(R.evaluate(null, {}), false);
});

test('facts from a Blueprint: genres, tags, system, arcs, misplacement, expansions, universe, length tier', () => {
  const f = R.facts(bp({
    genres: [{ fromTemplate: ref('genre.litrpg'), role: 'primary' }, { fromTemplate: ref('genre.cozy'), role: 'secondary' }],
    picks: [{ step: 'step.system', items: [{ fromTemplate: ref('system.multiverse'), values: [{ key: 'modules', value: 'status screen, titles' }], mode: 'chosen' }] }],
    arcs: [arc('arc.town', 300000), arc('arc.ascension', 100000), arc('arc.tutorial', 200000)],
    universe: { fromTemplate: ref('universe.city'), worlds: 1, regions: 1 },
    ladder: { fromTemplate: null, tiers: [{ name: 'F' }, { name: 'E' }], cap: 'hard' },
  }), lib);
  assert.equal(f['genre.primary'], 'genre.litrpg');
  assert.deepEqual(f['genre.all'], ['genre.litrpg', 'genre.cozy']);
  assert.ok(['litrpg', 'cozy', 'system'].every(t => /** @type {string[]} */ (f.tags).includes(t)));
  assert.equal(f['system.crunch'], 'balanced');
  assert.deepEqual(f['system.modules'], ['status screen', 'titles']);
  assert.equal(f['arcs.words'], 600000);
  assert.equal(f['arcs.expansions'], 1);
  assert.deepEqual(f['arcs.misplaced'], ['arc.tutorial']);            // the tutorial sits at the end
  assert.equal(f['arcs.wordsOff'], 0.7);
  assert.equal(f['universe.scope'], 'city');
  assert.equal(f['universe.floors'], 0);
  assert.equal(f['ladder.tiers'], 2);
  assert.equal(f['length.tier'], 'length.serial');
});

const fire = (/** @type {any} */ b) => R.run(shipped.rules, R.facts(b, lib)).map(e => e.id);

test('R1: 10M+ words in one small city warns; a realm-sized universe does not', () => {
  const ten = { words: 12000000, chapterWords: 2600, volumes: 50 };
  assert.ok(fire(bp({ length: ten, universe: { fromTemplate: ref('universe.city'), worlds: 1, regions: 1 } })).includes('rule.r1-10m-one-world'));
  assert.ok(!fire(bp({ length: ten, pov: 6, universe: { fromTemplate: ref('universe.city'), worlds: 1, regions: 5 } })).includes('rule.r1-10m-one-world'));
  assert.ok(!fire(bp({ length: ten, universe: { fromTemplate: ref('universe.city'), worlds: 4, regions: 1 } })).includes('rule.r1-10m-one-world'));
});

test('R3: 3M words with a 5-tier ladder warns unless an arc resets the baseline', () => {
  const ladder = { fromTemplate: null, tiers: ['F', 'E', 'D', 'C', 'B'].map(name => ({ name })), cap: 'hard' };
  const length = { words: 3500000, chapterWords: 2600, volumes: 15 };
  assert.ok(fire(bp({ length, ladder })).includes('rule.r3-ladder-too-short'));
  assert.ok(!fire(bp({ length, ladder, arcs: [arc('arc.ascension', 3500000)] })).includes('rule.r3-ladder-too-short'));
});

test('dismissed rules stay quiet; auto rules set only what the author has not touched', () => {
  const f = R.facts(bp({ arcs: [arc('arc.tutorial', 100000)] }), lib);
  assert.ok(R.run(shipped.rules, f).some(e => e.id === 'rule.r5-arc-words-off'));
  assert.ok(!R.run(shipped.rules, f, ['rule.r5-arc-words-off']).some(e => e.id === 'rule.r5-arc-words-off'));
  const auto = R.run(shipped.rules, f).find(e => e.id === 'rule.r7-deep-auto');
  assert.deepEqual(auto?.set, [{ key: 'deep', value: 'true' }]);
  assert.ok(!R.run(shipped.rules, f, [], ['deep']).some(e => e.id === 'rule.r7-deep-auto'));
});

test('steps: the System step shows for LitRPG, not for a cozy-only story', () => {
  const litrpg = R.visibleSteps(shipped.steps, R.facts(bp(), lib));
  const cozy = R.visibleSteps(shipped.steps, R.facts(bp({ genres: [{ fromTemplate: ref('genre.cozy'), role: 'primary' }] }), lib));
  assert.ok(litrpg.includes('step.system') && litrpg.includes('step.ladder'));
  assert.ok(!cozy.includes('step.system') && cozy.includes('step.stakes'));
  assert.ok(cozy.includes('step.magic') && !litrpg.includes('step.magic'), 'without a ladder, one page about power and its price');
  assert.ok(R.visibleSteps(shipped.steps, R.facts(bp({ romance: { heat: 2, promise: 'hea' } }), lib)).includes('step.romance'));
});

test('scores: affinity, genre and length fit rank cards; excludes become a conflict with a reason', () => {
  const s = R.scores(lib, 'system', R.facts(bp({ genres: [{ fromTemplate: ref('genre.litrpg'), role: 'primary' }, { fromTemplate: ref('genre.cozy'), role: 'secondary' }] }), lib));
  assert.equal(s[0].id, 'system.multiverse');
  assert.ok(s[0].recommended);
  const shop = s.find(x => x.id === 'system.shop');
  assert.deepEqual(shop?.conflicts, ['Conflicts with cozy']);
  assert.equal(shop?.recommended, false);
  assert.ok(s.find(x => x.id === 'system.hidden')?.unusual);            // 2M words is below its 5M minimum
});

const condArb = fc.letrec(tie => ({
  cond: fc.oneof({ depthSize: 'small' }, tie('leaf'), fc.record({ all: fc.array(tie('cond'), { maxLength: 3 }) }),
    fc.record({ any: fc.array(tie('cond'), { maxLength: 3 }) }), fc.record({ not: tie('cond') })),
  leaf: fc.record({ fact: fc.constantFrom('a', 'b', 'tags', 'missing'),
    op: fc.constantFrom('eq', 'ne', 'lt', 'lte', 'gt', 'gte', 'in', 'nin', 'contains', 'containsAny', 'containsNone', 'exists', 'bogus'),
    value: fc.oneof(fc.integer(), fc.string(), fc.boolean(), fc.array(fc.string(), { maxLength: 3 }), fc.constant(undefined)) }),
}));
const factsArb = fc.record({ a: fc.anything(), b: fc.integer(), tags: fc.array(fc.string(), { maxLength: 4 }) });

test('property: evaluate never throws, on any condition and any facts, valid or not', () => {
  fc.assert(fc.property(fc.oneof(condArb.cond, fc.anything()), factsArb, (c, f) => typeof R.evaluate(c, f) === 'boolean'));
});

test('property: not(not(c)) equals c', () => {
  fc.assert(fc.property(condArb.cond, factsArb, (c, f) => R.evaluate({ not: { not: c } }, f) === R.evaluate(c, f)));
});

test('property: facts never throw on a damaged Blueprint', () => {
  fc.assert(fc.property(fc.anything(), x => typeof R.facts(x, lib) === 'object'));
  fc.assert(fc.property(fc.record({ arcs: fc.oneof(fc.array(fc.anything()), fc.anything()), genres: fc.oneof(fc.array(fc.anything()), fc.anything()), picks: fc.oneof(fc.array(fc.anything()), fc.anything()), tropes: fc.anything(), people: fc.anything(), ladder: fc.anything(), universe: fc.anything(), length: fc.anything() }), x => typeof R.facts(x, lib) === 'object'));
});

test('structure scores follow the length: serial shapes lead from 1M words, standalone shapes below', () => {
  const lib = storySetup.load();
  const top = (/** @type {number} */ words) => R.scores(lib, 'structure', { 'length.words': words }).filter(s => s.recommended).map(s => s.id);
  assert.equal(top(2000000)[0], 'structure.serial-engine');
  assert.ok(!top(2000000).includes('structure.save-the-cat'));
  assert.equal(top(120000)[0], 'structure.three-act');
  assert.ok(!top(120000).includes('structure.serial-engine'));
});

test('length cards follow the main genre: its typical size leads, sizes in its range are fine, others are unusual', () => {
  const lib = storySetup.load();
  const s = R.scores(lib, 'length', { 'genre.primary': 'genre.litrpg', 'length.words': 12000000 });
  const by = Object.fromEntries(s.map(x => [x.id, x]));
  assert.equal(s[0].id, 'length.serial');                              // LitRPG typical 2M, whatever length is chosen now
  assert.equal(by['length.mega'].unusual, false);                       // 4M is still a normal LitRPG
  assert.equal(by['length.novella'].unusual, true);                     // under 300k is not
  assert.ok(s.every(x => !x.recommended || x.score >= 0));
});
